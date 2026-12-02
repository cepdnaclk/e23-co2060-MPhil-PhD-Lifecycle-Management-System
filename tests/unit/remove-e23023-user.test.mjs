import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../scripts/inspect-user-removal.mjs", () => ({ inspectUserRemoval: vi.fn() }));

import { inspectUserRemoval } from "../../scripts/inspect-user-removal.mjs";
import { removeInspectedUser, TARGET } from "../../scripts/remove-e23023-user.mjs";

function fixtures() {
  const user = { id: TARGET.userId, email: TARGET.email, firebaseUid: TARGET.firebaseUid,
    role: "ADMINISTRATOR", isActive: false };
  const firebaseUser = { uid: TARGET.firebaseUid, email: TARGET.email,
    disabled: true, customClaims: { role: "ADMINISTRATOR" } };
  let firebaseExists = true;
  const auth = {
    getUserByEmail: vi.fn(async () => {
      if (!firebaseExists) throw Object.assign(new Error(), { code: "auth/user-not-found" });
      return firebaseUser;
    }),
    getUser: vi.fn(async () => {
      if (!firebaseExists) throw Object.assign(new Error(), { code: "auth/user-not-found" });
      return firebaseUser;
    }),
    deleteUser: vi.fn(async () => { firebaseExists = false; }),
  };
  const tx = {
    $queryRaw: vi.fn(async () => [{ id: TARGET.userId, name: "public", matches: 0 }]),
    user: { findUnique: vi.fn(async () => ({ id: TARGET.userId })), deleteMany: vi.fn(async () => ({ count: 1 })) },
    administrator: { deleteMany: vi.fn(async () => ({ count: 1 })) },
    accountSettings: { deleteMany: vi.fn(async () => ({ count: 1 })) },
  };
  const snapshot = { user, applicationsByEmail: 0, otherActiveLinkedAdministrators: 3,
    references: [{ model: "Administrator", field: "userId", count: 1 },
      { model: "AccountSettings", field: "userId", count: 1 }] };
  inspectUserRemoval.mockResolvedValue(snapshot);
  const prisma = { $transaction: vi.fn(async (callback) => callback(tx)) };
  const options = { prisma, auth, projectId: TARGET.projectId };
  return { user, firebaseUser, auth, tx, snapshot, prisma, options };
}

describe("removing the inspected e23023 administrator", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("previews without changing either service", async () => {
    const { options, auth, tx } = fixtures();
    expect(await removeInspectedUser(options)).toMatchObject({ readOnly: true, firebaseExists: true });
    expect(tx.user.deleteMany).not.toHaveBeenCalled();
    expect(tx.administrator.deleteMany).not.toHaveBeenCalled();
    expect(tx.accountSettings.deleteMany).not.toHaveBeenCalled();
    expect(auth.deleteUser).not.toHaveBeenCalled();
  });

  it("refuses another Firebase project before any provider call", async () => {
    const { options, auth, prisma } = fixtures();
    await expect(removeInspectedUser({ ...options, projectId: "another-project", execute: true })).rejects.toThrow("only supports");
    expect(auth.getUser).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("refuses a recreated Firebase account using the same email", async () => {
    const { options, auth, prisma } = fixtures();
    auth.getUserByEmail.mockResolvedValue({ uid: "replacement-user", email: TARGET.email });
    await expect(removeInspectedUser({ ...options, execute: true })).rejects.toThrow("identity changed");
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(auth.deleteUser).not.toHaveBeenCalled();
  });

  it.each(["id", "firebaseUid", "email", "role", "isActive"])("refuses changed database %s", async (field) => {
    const { options, user, tx, auth } = fixtures();
    user[field] = field === "isActive" ? true : "changed";
    await expect(removeInspectedUser({ ...options, execute: true })).rejects.toThrow("Database identity");
    expect(tx.user.deleteMany).not.toHaveBeenCalled();
    expect(auth.deleteUser).not.toHaveBeenCalled();
  });

  it("refuses newly linked academic records", async () => {
    const { options, snapshot, tx, auth } = fixtures();
    snapshot.references.push({ model: "AdmissionExecution", field: "executedByUserId", count: 1 });
    await expect(removeInspectedUser({ ...options, execute: true })).rejects.toThrow("Additional linked records");
    expect(tx.administrator.deleteMany).not.toHaveBeenCalled();
    expect(auth.deleteUser).not.toHaveBeenCalled();
  });

  it.each(["applicationsByEmail", "otherActiveLinkedAdministrators"])("guards %s before deleting", async (field) => {
    const { options, snapshot, tx, auth } = fixtures();
    snapshot[field] = field === "applicationsByEmail" ? 1 : 0;
    await expect(removeInspectedUser({ ...options, execute: true })).rejects.toThrow();
    expect(tx.user.deleteMany).not.toHaveBeenCalled();
    expect(auth.deleteUser).not.toHaveBeenCalled();
  });

  it("stops when an email or UID remains in another row's JSON or text", async () => {
    const { options, tx, auth } = fixtures();
    tx.$queryRaw.mockImplementation(async (query) => [{
      id: TARGET.userId, name: "public",
      matches: query?.sql?.includes('"outbox_messages"') ? 1 : 0,
    }]);
    await expect(removeInspectedUser({ ...options, execute: true })).rejects.toThrow("OutboxMessage: 1");
    expect(tx.user.deleteMany).not.toHaveBeenCalled();
    expect(auth.deleteUser).not.toHaveBeenCalled();
  });

  it("parameterizes the identity scan and never places identity values in SQL text", async () => {
    const { options, tx } = fixtures();
    await removeInspectedUser(options);
    const scan = tx.$queryRaw.mock.calls.find(([query]) => query?.sql?.includes("to_jsonb"))[0];
    expect(scan.values).toEqual([TARGET.email, TARGET.userId, TARGET.firebaseUid]);
    expect(scan.sql).not.toContain(TARGET.email);
    expect(scan.sql).not.toContain(TARGET.userId);
    expect(scan.sql).not.toContain(TARGET.firebaseUid);
  });

  it("deletes only the fixed user, its two personal records, and its exact Firebase UID", async () => {
    const { options, tx, auth, prisma } = fixtures();
    const result = await removeInspectedUser({ ...options, execute: true });
    expect(result).toMatchObject({ readOnly: false, verifiedFirebaseAbsent: true,
      database: { deleted: { users: 1, administratorProfiles: 1, accountSettings: 1 } } });
    expect(tx.administrator.deleteMany).toHaveBeenCalledWith({ where: { userId: TARGET.userId } });
    expect(tx.accountSettings.deleteMany).toHaveBeenCalledWith({ where: { userId: TARGET.userId } });
    expect(tx.user.deleteMany).toHaveBeenCalledWith({ where: {
      id: TARGET.userId, email: TARGET.email, firebaseUid: TARGET.firebaseUid,
      role: "ADMINISTRATOR", isActive: false,
    } });
    expect(auth.deleteUser).toHaveBeenCalledExactlyOnceWith(TARGET.firebaseUid);
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), expect.objectContaining({ isolationLevel: "Serializable" }));
    expect(tx.user.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(auth.deleteUser.mock.invocationCallOrder[0]);
  });

  it("does not delete Firebase if the database transaction fails", async () => {
    const { options, tx, auth } = fixtures();
    tx.user.deleteMany.mockRejectedValue(new Error("Database failure"));
    await expect(removeInspectedUser({ ...options, execute: true })).rejects.toThrow("Database failure");
    expect(auth.deleteUser).not.toHaveBeenCalled();
  });

  it("reports a partial cleanup and supports retrying only Firebase", async () => {
    const { options, tx, snapshot, auth } = fixtures();
    auth.deleteUser.mockRejectedValueOnce(Object.assign(new Error(), { code: "auth/internal-error" }));
    await expect(removeInspectedUser({ ...options, execute: true })).rejects.toThrow("Database cleanup completed, but Firebase cleanup did not finish");
    snapshot.user = null;
    snapshot.references = [];
    tx.user.findUnique.mockResolvedValue(null);
    tx.user.deleteMany.mockClear();
    const result = await removeInspectedUser({ ...options, execute: true });
    expect(result).toMatchObject({ verifiedFirebaseAbsent: true, database: { existed: false, deleted: null } });
    expect(tx.user.deleteMany).not.toHaveBeenCalled();
    expect(auth.deleteUser).toHaveBeenLastCalledWith(TARGET.firebaseUid);
  });

  it("refuses an expected ID now attached to another email", async () => {
    const { options, snapshot, tx, auth } = fixtures();
    snapshot.user = null;
    snapshot.references = [];
    await expect(removeInspectedUser({ ...options, execute: true })).rejects.toThrow("Database identity");
    expect(tx.user.deleteMany).not.toHaveBeenCalled();
    expect(auth.deleteUser).not.toHaveBeenCalled();
  });
});
