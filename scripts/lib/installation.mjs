import { z } from "zod";
import { requiredBuckets, verifyPrivateBucket } from "./release-contract.mjs";

const input = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  displayName: z.string().trim().min(1).max(128).regex(/^[^\r\n]+$/),
  department: z.string().trim().max(160).optional(),
});

export class SetupError extends Error {}

export function parseAdministrator(values) {
  const result = input.safeParse(values);
  if (!result.success) throw new SetupError("Enter a valid institutional email and full name.");
  return result.data;
}

const limits = {
  "Academic documents": [50, ["application/pdf", "application/zip", "application/x-zip-compressed"]],
  "Profile pictures": [4, ["image/webp"]],
  "Messaging attachments": [4, [
    "application/pdf", "image/png", "image/jpeg", "text/plain", "audio/webm", "audio/ogg",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ]],
};

export async function provisionStorage(storage, env, create = false) {
  const expected = requiredBuckets(env);
  const { data, error } = await storage.listBuckets();
  if (error || !Array.isArray(data)) throw new SetupError("Cannot list storage buckets. Check the server credentials.");
  const missing = [];
  for (const bucket of expected) {
    const current = data.find((b) => b.id === bucket.name || b.name === bucket.name);
    if (current) verifyPrivateBucket(current, bucket);
    else missing.push(bucket);
  }
  if (missing.length && !create) {
    throw new SetupError("Missing private buckets: " + missing.map((b) => b.name).join(", "));
  }
  for (const bucket of missing) {
    const [mb, allowedMimeTypes] = limits[bucket.purpose];
    const status = await storage.createBucket(bucket.name, {
      public: false, fileSizeLimit: mb * 1024 * 1024, allowedMimeTypes,
    });
    if (status.error) throw new SetupError("Could not create private bucket " + bucket.name);
  }
  for (const bucket of expected) {
    const result = await storage.getBucket(bucket.name);
    if (result.error) throw new SetupError("Cannot verify bucket " + bucket.name);
    verifyPrivateBucket(result.data, bucket);
    const [mb, types] = limits[bucket.purpose];
    const { file_size_limit: size, allowed_mime_types: allowed } = result.data;
    if ((size != null && Number(size) < mb * 1024 * 1024) ||
        (allowed?.length && types.some((type) => !allowed.includes(type) && !allowed.includes(type.split("/")[0] + "/*")))) {
      throw new SetupError("Review existing file limits or MIME restrictions on " + bucket.name + ". No existing bucket was changed.");
    }
  }
  return missing.length;
}

export async function seedMissingRules(prisma, rules) {
  // Preserve any cohort settings already maintained by the institution.
  return prisma.programmeRule.createMany({ data: rules, skipDuplicates: true });
}

const role = "ADMINISTRATOR";

export async function verifyAdministrator(prisma, auth, email) {
  const accounts = await prisma.user.findMany({
    where: { role, isActive: true, firebaseUid: { not: null }, administrator: { isNot: null }, ...(email ? { email } : {}) },
    select: { firebaseUid: true, email: true },
  });
  for (const entry of accounts) {
    try {
      const identity = await auth.getUser(entry.firebaseUid);
      if (identity.uid === entry.firebaseUid && identity.email?.toLowerCase() === entry.email &&
          !identity.disabled && identity.customClaims?.role === role) return identity;
    } catch (error) {
      if (error.code !== "auth/user-not-found") throw error;
    }
  }
  throw new SetupError("No active administrator with a matching profile, Firebase login and role. Review the installation before proceeding.");
}

async function invite(identity, send) {
  try {
    await send(identity.email);
  } catch {
    throw new SetupError("Administrator created, invitation delivery unconfirmed. Fix SMTP or the authorized domain and run admin:resend for the same email.");
  }
}

export async function resendInvitation({ prisma, auth, send }, email) {
  const identity = await verifyAdministrator(prisma, auth, email);
  if (identity.metadata.lastSignInTime) throw new SetupError("This administrator has signed in. Use normal password recovery.");
  await invite(identity, send);
}

export async function bootstrapAdministrator({ prisma, auth, send }, values) {
  const { email, displayName, department } = parseAdministrator(values);
  const emptyOnly = async (db) => {
    if (await db.user.count()) {
      throw new SetupError("Bootstrap requires an empty user directory. Use Manage Users or recover the original administrator.");
    }
  };
  await emptyOnly(prisma);
  // Creating without a password prevents access until the recipient sets one.
  // Firebase rejects a duplicate email. Never adopt or promote a pre-existing UID.
  const identity = await auth.createUser({ email, displayName, disabled: false });
  try {
    await auth.setCustomUserClaims(identity.uid, { role });
    const confirmed = await auth.getUser(identity.uid);
    if (confirmed.disabled || confirmed.email !== email || confirmed.customClaims?.role !== role) {
      throw new SetupError("Firebase did not confirm the requested identity and role.");
    }
    await prisma.$transaction(async (tx) => {
      // Serialize the empty-directory check with other bootstrap attempts and user inserts.
      await tx.$executeRaw`LOCK TABLE "users" IN SHARE ROW EXCLUSIVE MODE`;
      await emptyOnly(tx);
      await tx.user.create({ data: {
        email, displayName, firebaseUid: identity.uid, role, isActive: true,
        administrator: { create: { department: department || null } },
      } });
    }, { isolationLevel: "ReadCommitted", timeout: 15000 });
  } catch (error) {
    // An interrupted SQL commit may have succeeded. Never delete a linked account.
    try {
      const linked = await prisma.user.findUnique({ where: { firebaseUid: identity.uid }, select: { id: true } });
      if (!linked) await auth.deleteUser(identity.uid);
      else throw new Error("Commit outcome uncertain");
    } catch {
      throw new SetupError("Could not confirm rollback. Inspect this email in Firebase and the user directory before retrying.");
    }
    throw error;
  }
  await invite(identity, send);
}
