import { createInterface } from "node:readline/promises";
import { readFileSync } from "node:fs";
import { stdin, stdout } from "node:process";
import { PrismaClient } from "@prisma/client";
import nextEnv from "@next/env";
import nodemailer from "nodemailer";
import { cert, deleteApp, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { z } from "zod";
import { AUTH_COMPLETION_PATHS, buildAppPasswordActionLink } from "../src/lib/auth/email-actions.ts";
import { emailButton, emailHeading, emailHtml, renderEmailForDelivery } from "../src/lib/email-layout.ts";
import { checkConfiguration, checkPolicy, run, storageClient, verifyDatabase } from "./release-backend.mjs";
import { validateReleaseTarget, requiredBuckets } from "./lib/release-contract.mjs";
import {
  bootstrapAdministrator, parseAdministrator, provisionStorage, resendInvitation,
  seedMissingRules, SetupError, verifyAdministrator,
} from "./lib/installation.mjs";

const commands = ["setup", "storage", "bootstrap", "resend", "doctor"];
const [command, ...args] = process.argv.slice(2);
const rules = JSON.parse(readFileSync(new URL("../src/lib/programmes/programme-rules.json", import.meta.url)));

async function administratorInput(env) {
  const terminal = stdin.isTTY && stdout.isTTY ? createInterface({ input: stdin, output: stdout }) : null;
  try {
    const ask = async (key, label) => {
      if (env[key]?.trim()) return env[key].trim();
      if (!terminal) throw new SetupError("Set " + key + " for non-interactive use.");
      return (await terminal.question(label + ": ")).trim();
    };
    const email = (await ask("BOOTSTRAP_ADMIN_EMAIL", "Institutional email")).toLowerCase();
    if (!z.email().safeParse(email).success) throw new SetupError("Invalid administrator email.");
    const values = command === "resend" ? { email } : parseAdministrator({
      email, displayName: await ask("BOOTSTRAP_ADMIN_NAME", "Full name"),
      department: env.BOOTSTRAP_ADMIN_DEPARTMENT || (terminal ? await terminal.question("Department (optional): ") : ""),
    });
    if (terminal) {
      const confirm = await terminal.question("Confirm recipient by retyping " + email + ": ");
      if (confirm.trim().toLowerCase() !== email) throw new SetupError("Confirmation did not match.");
    }
    return values;
  } finally {
    terminal?.close();
  }
}

function mailer(env) {
  const port = Number(env.SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new SetupError("Invalid SMTP_PORT.");
  return nodemailer.createTransport({
    host: env.SMTP_HOST, port, secure: port === 465, requireTLS: true,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000,
  });
}

async function main() {
  if (!commands.includes(command) || args.length > 1 || (args.length && !["--help", "--apply"].includes(args[0]))) {
    throw new SetupError("Choose setup, storage, bootstrap, resend or doctor. Only --help and --apply are accepted.");
  }
  if (args[0] === "--help" || (command !== "doctor" && args[0] !== "--apply")) {
    console.log("IT operations: setup, storage, bootstrap and resend require --apply. doctor is read-only.");
    console.log("See docs/operations/HANDOVER.md for the reviewed targets and first administrator.");
    return;
  }
  if (command === "doctor" && args.length) throw new SetupError("Doctor is read-only.");
  nextEnv.loadEnvConfig(process.cwd(), false);
  const env = process.env;
  let target;
  try {
    target = command === "storage" ? validateReleaseTarget(env) : checkConfiguration(env);
    requiredBuckets(env);
  } catch (error) {
    throw new SetupError(error.message);
  }
  console.log("Reviewed Supabase project", target.ref);
  const storage = storageClient(target, env);
  if (command === "storage") {
    console.log("New private buckets created:", await provisionStorage(storage, env, true));
    return;
  }
  console.log("Firebase project", env.FIREBASE_PROJECT_ID, "Application", env.APP_BASE_URL);
  const dbEnv = { ...env, DATABASE_URL: target.databaseUrl };
  const prisma = new PrismaClient({ datasourceUrl: target.databaseUrl });
  const app = initializeApp({
    credential: cert({
      projectId: env.FIREBASE_PROJECT_ID, clientEmail: env.FIREBASE_CLIENT_EMAIL,
      privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
    }),
  });
  const auth = getAuth(app);
  const transport = mailer(env);
  const send = async (email) => {
    const provider = await auth.generatePasswordResetLink(email, {
      url: new URL(AUTH_COMPLETION_PATHS.setup, env.APP_BASE_URL).href,
    });
    const link = buildAppPasswordActionLink(provider, env.APP_BASE_URL, "setup");
    const info = await transport.sendMail({
      from: env.SMTP_FROM, to: email, subject: "Set up your PGSMS administrator account",
      ...renderEmailForDelivery(emailHtml`
        ${emailHeading("Set up your administrator account")}
        <p>University IT has created your PG Coordinator account. Use this one-time link to choose your password.</p>
        ${emailButton("Set your password", link)}
        <p>If you did not expect this invitation, contact University IT.</p>
      `),
      text: "University IT has provisioned your PG Coordinator account. Set your own password using this one-time link:\n\n" +
        link + "\n\nIf you did not expect this invitation, contact University IT.",
    });
    if (!info.accepted.length || info.rejected.length) throw new SetupError("SMTP did not accept the invitation.");
  };

  let phase = "checking prerequisites";
  try {
    checkPolicy(dbEnv);
    phase = "checking Firebase Admin access";
    await auth.listUsers(1);
    phase = "verifying SMTP";
    await transport.verify();
    console.log("Firebase and SMTP connections verified.");
    phase = "checking database";
    if (command === "setup") {
      const [directory] = await prisma.$queryRaw`SELECT to_regclass('public.users') IS NOT NULL AS present`;
      if (directory.present && await prisma.user.count()) {
        throw new SetupError("Already initialized. Use system:doctor and the release workflow for updates.");
      }
    }
    if (command === "bootstrap" && await prisma.user.count()) throw new SetupError("User directory is populated. Bootstrap refused.");
    const admin = command === "doctor" ? null : await administratorInput(env);
    if (command === "setup" || command === "bootstrap") {
      phase = "checking the proposed email";
      try {
        await auth.getUserByEmail(admin.email);
        throw new SetupError("This Firebase address already exists. Review it manually. No identity was adopted.");
      } catch (error) {
        if (error.code !== "auth/user-not-found") throw error;
      }
    }
    if (command === "setup" || command === "doctor") {
      phase = "verifying private storage";
      const count = await provisionStorage(storage, env, command === "setup");
      console.log("Three private storage buckets verified. Created", count);
    }
    phase = "checking migrations";
    if (command === "setup") run("scripts/deploy-migrations.mjs", [], dbEnv);
    await verifyDatabase(prisma, dbEnv);
    if (command === "setup" || command === "bootstrap") await seedMissingRules(prisma, rules);
    for (const { programType, studyMode } of rules) {
      if (!await prisma.programmeRule.findFirst({ where: { programType, studyMode, isActive: true } })) {
        throw new SetupError("Review missing or inactive programme rules before continuing.");
      }
    }
    phase = "verifying administrator access";
    if (command === "doctor") {
      await verifyAdministrator(prisma, auth);
      console.log("Programme rules and an active linked administrator verified. No changes made.");
      return;
    }
    const services = { prisma, auth, send };
    if (command === "resend") await resendInvitation(services, admin.email);
    else await bootstrapAdministrator(services, admin);
    await verifyAdministrator(prisma, auth, admin.email);
    console.log("Active administrator verified. SMTP accepted the password setup email.");
  } catch (error) {
    if (error instanceof SetupError) throw error;
    throw new SetupError("Failed while " + phase + ". Check configuration and provider status. " +
      (error.code?.match?.(/^(auth\/[a-z-]+|P\d{4}|E[A-Z]+)$/)?.[0] || ""));
  } finally {
    transport.close();
    await prisma.$disconnect();
    await deleteApp(app);
  }
}

main().catch((error) => {
  console.error(error instanceof SetupError ? error.message : "Setup stopped. Check server credentials and configuration.");
  process.exitCode = 1;
});
