import { pathToFileURL } from "node:url";
import nextEnv from "@next/env";
import { Prisma, PrismaClient } from "@prisma/client";
import { cert, deleteApp, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { inspectUserRemoval } from "./inspect-user-removal.mjs";

// Fixed to the identity returned by the reviewed inspection. A recreated account
// with the same email must be inspected separately before it can be removed.
export const TARGET = Object.freeze({
  email: "e23023@eng.pdn.ac.lk",
  userId: "cmx0nl21v0004vwpm04rjamjc",
  firebaseUid: "F9BYPnIWstXyevPbBeLsN20cZXy2",
  projectId: "test-b069c",
});

export class UserRemovalError extends Error {}

async function findFirebaseUser(operation) {
  try {
    return await operation();
  } catch (error) {
    if (error.code === "auth/user-not-found") return null;
    throw error;
  }
}

async function inspectFirebaseTarget(auth) {
  const [byEmail, byUid] = await Promise.all([
    findFirebaseUser(() => auth.getUserByEmail(TARGET.email)),
    findFirebaseUser(() => auth.getUser(TARGET.firebaseUid)),
  ]);
  if ((byEmail && byEmail.uid !== TARGET.firebaseUid) ||
      (byUid && (byUid.uid !== TARGET.firebaseUid || byUid.email?.toLowerCase() !== TARGET.email))) {
    throw new UserRemovalError("Firebase identity changed. Nothing further will be deleted; inspect the account again.");
  }
  const user = byUid ?? byEmail;
  if (user && (!user.disabled || user.customClaims?.role !== "ADMINISTRATOR")) {
    throw new UserRemovalError("Firebase account state changed from the inspected, disabled administrator.");
  }
  return user;
}

function validateDatabaseSnapshot(snapshot, byId) {
  const user = snapshot.user;
  if ((byId && (!user || byId.id !== user.id)) ||
      (user && (user.id !== TARGET.userId || user.email.toLowerCase() !== TARGET.email ||
        user.firebaseUid !== TARGET.firebaseUid || user.role !== "ADMINISTRATOR" || user.isActive))) {
    throw new UserRemovalError("Database identity or account state changed. Inspect the account again.");
  }
  if (snapshot.applicationsByEmail) {
    throw new UserRemovalError("Applications now use this email. No database records were deleted.");
  }
  if (snapshot.otherActiveLinkedAdministrators < 1) {
    throw new UserRemovalError("No other active, linked administrator was found. Restore administrator access first.");
  }
  const allowed = new Set(["AccountSettings.userId", "Administrator.userId"]);
  const unexpected = snapshot.references.filter(({ model, field, count }) =>
    !allowed.has(`${model}.${field}`) || count > 1);
  if (unexpected.length) {
    throw new UserRemovalError(`Additional linked records need review: ${unexpected.map(({ model, field }) => `${model}.${field}`).join(", ")}. No database records were deleted.`);
  }
}

async function assertNoOtherIdentityMentions(tx) {
  const [schema] = await tx.$queryRaw`SELECT current_schema() AS "name"`;
  if (!schema?.name) throw new UserRemovalError("Could not determine the database schema.");
  const quote = (identifier) => `"${identifier.replaceAll('"', '""')}"`;
  const ownedModels = new Set(["User", "Administrator", "AccountSettings"]);
  const remaining = [];
  for (const model of Prisma.dmmf.datamodel.models) {
    if (ownedModels.has(model.name)) continue;
    // Identifiers come from PostgreSQL and the generated Prisma schema; values
    // remain parameters. This also detects IDs/email embedded in JSON or text.
    const table = Prisma.raw(`${quote(schema.name)}.${quote(model.dbName ?? model.name)}`);
    const [result] = await tx.$queryRaw(Prisma.sql`
      SELECT count(*)::int AS "matches" FROM ${table} AS record
      WHERE strpos(lower(to_jsonb(record)::text), lower(${TARGET.email})) > 0
         OR strpos(lower(to_jsonb(record)::text), lower(${TARGET.userId})) > 0
         OR strpos(lower(to_jsonb(record)::text), lower(${TARGET.firebaseUid})) > 0
    `);
    if (!Number.isInteger(result?.matches)) throw new UserRemovalError("Identity-reference scan did not complete.");
    if (result.matches) remaining.push(`${model.name}: ${result.matches}`);
  }
  if (remaining.length) {
    throw new UserRemovalError(`Other rows mention this identity and need review: ${remaining.join(", ")}. No database records were deleted.`);
  }
}

export async function removeInspectedUser({ prisma, auth, projectId, execute = false }) {
  if (projectId !== TARGET.projectId) {
    throw new UserRemovalError(`This command only supports Firebase project ${TARGET.projectId}.`);
  }
  const firebaseUser = await inspectFirebaseTarget(auth);
  const database = await prisma.$transaction(async (tx) => {
    // Lock the reviewed user while checking links and deleting its local records.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${TARGET.userId} FOR UPDATE`;
    const snapshot = await inspectUserRemoval(TARGET.email, tx);
    const byId = await tx.user.findUnique({ where: { id: TARGET.userId }, select: { id: true } });
    validateDatabaseSnapshot(snapshot, byId);
    await assertNoOtherIdentityMentions(tx);
    if (!execute || !snapshot.user) {
      return { existed: Boolean(snapshot.user), references: snapshot.references, deleted: null };
    }
    const administrator = await tx.administrator.deleteMany({ where: { userId: TARGET.userId } });
    const settings = await tx.accountSettings.deleteMany({ where: { userId: TARGET.userId } });
    const user = await tx.user.deleteMany({
      where: { id: TARGET.userId, email: snapshot.user.email, firebaseUid: TARGET.firebaseUid,
        role: "ADMINISTRATOR", isActive: false },
    });
    if (user.count !== 1) throw new UserRemovalError("User changed during removal; the database transaction was rolled back.");
    return { existed: true, deleted: { administratorProfiles: administrator.count, accountSettings: settings.count, users: user.count } };
  }, { isolationLevel: "Serializable", maxWait: 10_000, timeout: 60_000 });

  if (!execute) {
    return { readOnly: true, target: TARGET, database, firebaseExists: Boolean(firebaseUser) };
  }

  // Firebase cannot participate in the SQL transaction. Recheck the fixed UID
  // after commit; rerunning this command completes Firebase cleanup if it fails.
  let firebaseDeleted = false;
  try {
    if (await inspectFirebaseTarget(auth)) {
      try {
        await auth.deleteUser(TARGET.firebaseUid);
        firebaseDeleted = true;
      } catch (error) {
        if (error.code !== "auth/user-not-found") throw error;
      }
    }
    if (await inspectFirebaseTarget(auth)) throw new Error("Firebase user still exists.");
  } catch (error) {
    const detail = error instanceof UserRemovalError ? error.message : `Provider error: ${error.code ?? error.name}.`;
    throw new UserRemovalError(`Database cleanup completed, but Firebase cleanup did not finish. ${detail} Rerun this command after resolving the issue.`);
  }
  return { readOnly: false, target: TARGET, database, firebaseDeleted, verifiedFirebaseAbsent: true };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === "--help") {
    console.log(`Preview: node scripts/remove-e23023-user.mjs\nDelete ${TARGET.email}: node scripts/remove-e23023-user.mjs --execute`);
    return;
  }
  if (args.length && (args.length !== 1 || args[0] !== "--execute")) {
    throw new UserRemovalError("Use no arguments for a preview, or --execute to delete the inspected account.");
  }
  nextEnv.loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail,
    FIREBASE_PRIVATE_KEY: privateKey } = process.env;
  if (projectId !== TARGET.projectId || !clientEmail || !privateKey) {
    throw new UserRemovalError(`Configure Firebase Admin credentials for ${TARGET.projectId}.`);
  }
  const app = initializeApp({
    credential: cert({ projectId, clientEmail, privateKey: privateKey.replace(/\\n/g, "\n") }),
  }, "remove-inspected-e23023-user");
  const prisma = new PrismaClient({ log: [] });
  try {
    console.log(JSON.stringify(await removeInspectedUser({
      prisma, auth: getAuth(app), projectId, execute: args[0] === "--execute",
    }), null, 2));
  } finally {
    await Promise.allSettled([prisma.$disconnect(), deleteApp(app)]);
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch((error) => {
    console.error(error instanceof UserRemovalError ? error.message :
      `Removal failed before completion: ${error.code ?? error.errorCode ?? error.name}. Provider details were omitted to protect credentials.`);
    process.exitCode = 1;
  });
}
