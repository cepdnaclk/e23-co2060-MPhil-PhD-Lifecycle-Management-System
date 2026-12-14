import { describe, expect, it, vi } from "vitest";
import {
  bootstrapAdministrator, provisionStorage, resendInvitation, seedMissingRules, verifyAdministrator,
} from "../../scripts/lib/installation.mjs";
import { validateIdentityTarget, validateReleaseTarget } from "../../scripts/lib/release-contract.mjs";

const input = { email: " User@campus.test ", displayName: "PG Coordinator", department: "Computing" };
const identity = {
  uid: "new-id", email: "user@campus.test", customClaims: { role: "ADMINISTRATOR" }, metadata: {},
};
function services() {
  const user = {
    count: vi.fn().mockResolvedValue(0),
    create: vi.fn(),
    findUnique: vi.fn().mockResolvedValue(null),
    findMany: vi.fn().mockResolvedValue([{ email: identity.email, firebaseUid: identity.uid }]),
  };
  const tx = { user, $executeRaw: vi.fn() };
  return {
    prisma: { ...tx, $transaction: vi.fn((fn) => fn(tx)) },
    auth: {
      createUser: vi.fn().mockResolvedValue(identity),
      getUser: vi.fn().mockResolvedValue(identity),
      setCustomUserClaims: vi.fn(), deleteUser: vi.fn(),
    },
    send: vi.fn(),
  };
}

describe("University IT initialization", () => {
  it("creates a passwordless identity and linked profile before sending a setup email", async () => {
    const s = services();
    await bootstrapAdministrator(s, input);
    expect(s.auth.createUser).toHaveBeenCalledWith({ email: identity.email, displayName: input.displayName, disabled: false });
    expect(s.auth.setCustomUserClaims).toHaveBeenCalledWith(identity.uid, identity.customClaims);
    expect(s.prisma.$executeRaw).toHaveBeenCalledOnce();
    expect(s.prisma.user.create).toHaveBeenCalledWith({ data: {
      email: identity.email, displayName: input.displayName, role: "ADMINISTRATOR", firebaseUid: identity.uid,
      isActive: true, administrator: { create: { department: input.department } },
    } });
    expect(s.send).toHaveBeenCalledWith(identity.email);
    expect(s.prisma.user.create.mock.invocationCallOrder[0]).toBeLessThan(s.send.mock.invocationCallOrder[0]);
  });
  it("rejects invalid recipients and nonempty directories before making provider changes", async () => {
    const s = services();
    await expect(bootstrapAdministrator(s, { ...input, email: "invalid" })).rejects.toThrow();
    s.prisma.user.count.mockResolvedValue(1);
    await expect(bootstrapAdministrator(s, input)).rejects.toThrow(/empty user/);
    expect(s.auth.createUser).not.toHaveBeenCalled();
  });
  it("does not adopt or delete an existing Firebase login", async () => {
    const s = services();
    s.auth.createUser.mockRejectedValue(new Error("duplicate"));
    await expect(bootstrapAdministrator(s, input)).rejects.toThrow("duplicate");
    expect(s.auth.setCustomUserClaims).not.toHaveBeenCalled();
    expect(s.auth.deleteUser).not.toHaveBeenCalled();
  });
  it.each(["concurrent setup", "profile error", "claims error"])("compensates only the newly created identity after %s", async (stage) => {
    const s = services();
    if (stage === "concurrent setup") s.prisma.user.count.mockResolvedValueOnce(0).mockResolvedValueOnce(1);
    if (stage === "profile error") s.prisma.user.create.mockRejectedValue(new Error("profile"));
    if (stage === "claims error") s.auth.setCustomUserClaims.mockRejectedValue(new Error("claims"));
    await expect(bootstrapAdministrator(s, input)).rejects.toThrow();
    expect(s.auth.deleteUser).toHaveBeenCalledWith(identity.uid);
    expect(s.send).not.toHaveBeenCalled();
  });
  it("keeps the linked UID when the SQL commit outcome is uncertain", async () => {
    const s = services();
    s.prisma.$transaction.mockRejectedValue(new Error("timeout"));
    s.prisma.user.findUnique.mockResolvedValue({ id: "linked" });
    await expect(bootstrapAdministrator(s, input)).rejects.toThrow(/rollback/);
    expect(s.auth.deleteUser).not.toHaveBeenCalled();
  });
  it("supports invite retry without a second account and refuses after first login", async () => {
    const s = services();
    s.send.mockRejectedValueOnce(new Error("SMTP secret"));
    await expect(bootstrapAdministrator(s, input)).rejects.toThrow(/admin:resend/);
    expect(s.auth.deleteUser).not.toHaveBeenCalled();
    await resendInvitation(s, identity.email);
    s.auth.getUser.mockResolvedValue({ ...identity, metadata: { lastSignInTime: "yesterday" } });
    await expect(resendInvitation(s, identity.email)).rejects.toThrow(/password recovery/);
    expect(s.send).toHaveBeenCalledTimes(2);
    expect(s.auth.createUser).toHaveBeenCalledOnce();
  });
  it.each([{ disabled: true }, { email: "another@campus.test" }, { customClaims: {} }])("rejects invalid linked identity %o", async (change) => {
    const s = services();
    s.auth.getUser.mockResolvedValue({ ...identity, ...change });
    await expect(verifyAdministrator(s.prisma, s.auth)).rejects.toThrow(/No active/);
  });
  it("does not overwrite custom programme settings", async () => {
    const prisma = { programmeRule: { createMany: vi.fn() } };
    const rules = [{ programType: "PHD" }];
    await seedMissingRules(prisma, rules);
    expect(prisma.programmeRule.createMany).toHaveBeenCalledWith({ data: rules, skipDuplicates: true });
  });
});

const buckets = {
  SUPABASE_STORAGE_BUCKET: "PGMS",
  SUPABASE_PROFILE_STORAGE_BUCKET: "avatars",
  SUPABASE_MESSAGING_STORAGE_BUCKET: "chat",
};
function fakeStorage(initial = []) {
  const data = [...initial];
  return {
    listBuckets: vi.fn(async () => ({ data })),
    getBucket: vi.fn(async (name) => ({ data: data.find((b) => b.id === name) })),
    createBucket: vi.fn(async (name, config) => {
      data.push({ id: name, public: config.public });
      return {};
    }),
  };
}
describe("private storage", () => {
  it("verifies without provisioning, then provisions missing buckets once", async () => {
    const storage = fakeStorage([{ id: "PGMS", public: false }]);
    await expect(provisionStorage(storage, buckets)).rejects.toThrow(/Missing/);
    expect(storage.createBucket).not.toHaveBeenCalled();
    expect(await provisionStorage(storage, buckets, true)).toBe(2);
    expect(await provisionStorage(storage, buckets, true)).toBe(0);
    expect(storage.createBucket).toHaveBeenCalledTimes(2);
    expect(storage.createBucket).toHaveBeenCalledWith("avatars", {
      public: false, allowedMimeTypes: ["image/webp"], fileSizeLimit: 4194304,
    });
  });
  it("refuses a public bucket before creating anything", async () => {
    const storage = fakeStorage([{ id: "chat", public: true }]);
    await expect(provisionStorage(storage, buckets, true)).rejects.toThrow(/public/);
    expect(storage.createBucket).not.toHaveBeenCalled();
  });
});

describe("target checks", () => {
  const id = "campus-test";
  const env = {
    RELEASE_FIREBASE_PROJECT_ID: id, FIREBASE_PROJECT_ID: id, NEXT_PUBLIC_FIREBASE_PROJECT_ID: id,
    FIREBASE_CLIENT_EMAIL: "admin@campus-test.iam.gserviceaccount.com",
    APP_BASE_URL: "https://campus.test", RELEASE_APP_URL: "https://campus.test",
  };
  it("pins both Firebase projects and the invitation destination", () => {
    expect(validateIdentityTarget(env)).toBe(env.APP_BASE_URL);
    for (const change of [{ FIREBASE_PROJECT_ID: "other" }, { NEXT_PUBLIC_FIREBASE_PROJECT_ID: "other" },
      { APP_BASE_URL: "https://localhost", RELEASE_APP_URL: "https://localhost" },
      { APP_BASE_URL: "https://other.test" }, { PGLMS_SEED_SAMPLE_DATA: "true" }, { FILE_SCAN_MODE: "structural" }]) {
      expect(() => validateIdentityTarget({ ...env, ...change })).toThrow();
    }
  });
  it("rejects target overrides in the URL", () => {
    const ref = "abcdefghijklmnopqrst";
    const db = "postgresql://postgres:dev@db." + ref + ".supabase.co:5432/postgres?sslmode=require";
    for (const extra of ["&schema=public&schema=other", "&host=other", "&sslmode=disable"]) {
      expect(() => validateReleaseTarget({
        RELEASE_SUPABASE_PROJECT_REF: ref, SUPABASE_URL: "https://" + ref + ".supabase.co",
        DATABASE_URL: db + extra, SUPABASE_SERVICE_ROLE_KEY: "test",
      })).toThrow(/parameter/);
    }
  });
});
