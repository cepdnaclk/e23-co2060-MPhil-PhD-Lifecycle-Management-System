import { pathToFileURL } from "node:url";
import nextEnv from "@next/env";
import { Prisma, PrismaClient } from "@prisma/client";
import { cert, deleteApp, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const PROFILE_MODELS = ["Student", "Supervisor", "Examiner", "Administrator", "Hod"];
const USER_ID_FIELDS = new Set([
  "updatedBy", "assignedByUserId", "submittedByUserId", "applicabilityRecordedBy",
  "statusRecordedBy", "supervisorUserId", "returnedByUserId", "approvedByUserId",
  "examinerUserId", "ownerUserId", "actorUserId",
]);

function delegate(client, modelName) {
  return client[modelName[0].toLowerCase() + modelName.slice(1)];
}

async function inspectFirebase(email, expectedUid) {
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail,
    FIREBASE_PRIVATE_KEY: privateKey } = process.env;
  if (!projectId || !clientEmail || !privateKey) {
    return { status: "not checked: Firebase Admin credentials are missing" };
  }
  const app = initializeApp({
    credential: cert({ projectId, clientEmail, privateKey: privateKey.replace(/\\n/g, "\n") }),
  }, "user-removal-inspection");
  try {
    const auth = getAuth(app);
    let byEmail;
    try {
      byEmail = await auth.getUserByEmail(email);
    } catch (error) {
      if (error.code !== "auth/user-not-found") throw error;
    }
    let byUid;
    if (expectedUid) {
      try {
        byUid = await auth.getUser(expectedUid);
      } catch (error) {
        if (error.code !== "auth/user-not-found") throw error;
      }
    }
    return {
      projectId,
      accountByEmail: byEmail ? {
        uid: byEmail.uid, email: byEmail.email, displayName: byEmail.displayName,
        role: byEmail.customClaims?.role, disabled: byEmail.disabled,
      } : null,
      linkedUidExists: expectedUid ? Boolean(byUid) : null,
      linkedUidEmail: byUid?.email ?? null,
      identityMismatch: Boolean(
        (byEmail && expectedUid && byEmail.uid !== expectedUid) ||
        (byUid && byUid.email?.toLowerCase() !== email)
      ),
    };
  } catch (error) {
    return { projectId, status: "Firebase inspection failed", code: error.code ?? error.name };
  } finally {
    await deleteApp(app);
  }
}

export async function inspectUserRemoval(email, prisma) {
  const users = await prisma.user.findMany({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { id: true, email: true, displayName: true, role: true, firebaseUid: true, isActive: true },
  });
  if (users.length > 1) throw new Error("Multiple database accounts match this email; investigate before deletion.");
  const user = users[0] ?? null;
  const references = [];
  const targets = new Map();
  if (user) {
    targets.set("User", [user.id]);
    for (const name of PROFILE_MODELS) {
      const profiles = await delegate(prisma, name).findMany({
        where: { userId: user.id }, select: { id: true },
      });
      if (profiles.length) targets.set(name, profiles.map(({ id }) => id));
    }
    for (const model of Prisma.dmmf.datamodel.models) {
      const foreignKeys = new Set();
      for (const field of model.fields) {
        for (const name of field.relationFromFields ?? []) foreignKeys.add(name);
        const ids = targets.get(field.type);
        if (!ids || field.relationFromFields?.length !== 1 || field.relationToFields?.[0] !== "id") continue;
        const name = field.relationFromFields[0];
        const count = await delegate(prisma, model.name).count({ where: { [name]: { in: ids } } });
        if (count) references.push({ model: model.name, field: name, count, onDelete: field.relationOnDelete ?? "default" });
      }
      for (const field of model.fields) {
        if (field.kind !== "scalar" || foreignKeys.has(field.name) || !USER_ID_FIELDS.has(field.name)) continue;
        const count = await delegate(prisma, model.name).count({ where: { [field.name]: user.id } });
        if (count) references.push({ model: model.name, field: field.name, count, onDelete: "no foreign key; requires explicit cleanup" });
      }
    }
  }
  const applicationsByEmail = await prisma.application.count({
    where: { applicantEmail: { equals: email, mode: "insensitive" } },
  });
  const otherActiveLinkedAdministrators = await prisma.user.count({
    where: { role: "ADMINISTRATOR", isActive: true, firebaseUid: { not: null },
      email: { not: email, mode: "insensitive" } },
  });
  return { user, references, applicationsByEmail, otherActiveLinkedAdministrators };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === "--help") {
    console.log("Read-only preview: node scripts/inspect-user-removal.mjs --email person@example.com");
    return;
  }
  if (args.length !== 2 || args[0] !== "--email" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(args[1])) {
    throw new Error("Usage: node scripts/inspect-user-removal.mjs --email person@example.com");
  }
  nextEnv.loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");
  const email = args[1].trim().toLowerCase();
  const prisma = new PrismaClient({ log: [] });
  try {
    const database = await inspectUserRemoval(email, prisma);
    const firebase = await inspectFirebase(email, database.user?.firebaseUid);
    console.log(JSON.stringify({
      readOnly: true, email, database, firebase,
      notes: [
        "No database, Firebase, email, or storage changes were made.",
        "Counts describe direct references and may overlap; they are not a complete deletion plan.",
        "Academic descendants, stored files, and references inside free text or JSON need separate review.",
        "Other administrator Firebase accounts have not been verified.",
      ],
    }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch((error) => {
    // Provider errors can contain connection details; print a code, never credentials.
    console.error("Inspection failed:", error.code ?? error.errorCode ?? error.name);
    if (error.constructor === Error) console.error(error.message);
    process.exitCode = 1;
  });
}
