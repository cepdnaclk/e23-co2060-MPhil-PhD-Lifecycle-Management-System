import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedUserContext } from "@/types/auth";

const { findFirst, findMany, updateMany, deleteMany, download, remove, getBucket, transaction } = vi.hoisted(() => ({
  findFirst: vi.fn(), findMany: vi.fn(), updateMany: vi.fn(), deleteMany: vi.fn(),
  download: vi.fn(), remove: vi.fn(), getBucket: vi.fn(), transaction: vi.fn(),
}));
vi.mock("@/lib/storage", () => ({
  getSupabaseClient: () => ({ storage: { getBucket, from: () => ({ download, remove }) } }),
}));
vi.mock("@/lib/prisma/client", () => ({
  prisma: { accountAvatar: { findFirst, findMany, updateMany, deleteMany }, $transaction: transaction },
}));

import { cleanupAccountAvatars, finalizeAccountAvatar, readAccountAvatar } from "@/lib/account/avatar-storage";

const auth: AuthenticatedUserContext = {
  uid: "fixture-firebase", firebaseUid: "fixture-firebase", userId: "fixture-user", role: "ADMINISTRATOR",
};

describe("private avatar lifecycle", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("SUPABASE_PROFILE_STORAGE_BUCKET", "profile-test");
    vi.stubEnv("SUPABASE_STORAGE_BUCKET", "academic-test");
    vi.stubEnv("SUPABASE_URL", "https://storage.example.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-fixture-key");
    getBucket.mockResolvedValue({ data: { public: false } });
    remove.mockResolvedValue({ error: null });
    deleteMany.mockResolvedValue({ count: 1 });
    transaction.mockImplementation(async (callback) => callback({
      $queryRaw: async () => [{ id: auth.userId }], accountAvatar: { findMany, updateMany },
    }));
  });

  it("looks up the active asset by owner and refuses delivery from a public bucket", async () => {
    findFirst.mockResolvedValue({ id: "asset", userId: auth.userId });
    download.mockResolvedValue({ data: new Blob(["image fixture"]) });
    await readAccountAvatar(auth, 128);
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: auth.userId, state: "ACTIVE" } }));
    expect(download).toHaveBeenCalledWith("fixture-user/asset/128.webp");
    getBucket.mockResolvedValueOnce({ data: { public: true } });
    await expect(readAccountAvatar(auth, 384)).rejects.toMatchObject({ status: 503 });
    expect(download).toHaveBeenCalledTimes(1);
  });

  it("promotes only an owner-staged upload and cleans up the previous picture after commit", async () => {
    findMany.mockResolvedValue([{ userId: auth.userId, id: "old" }]);
    updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    await expect(finalizeAccountAvatar(auth, "unavailable-upload")).rejects.toMatchObject({ status: 404 });
    expect(updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: "unavailable-upload", userId: auth.userId, state: "STAGED" }),
    }));
    expect(remove).not.toHaveBeenCalled();
    updateMany.mockResolvedValue({ count: 1 });
    await finalizeAccountAvatar(auth, "new");
    expect(remove).toHaveBeenCalledWith(["fixture-user/old/128.webp", "fixture-user/old/384.webp"]);
  });

  it("sweeps expired staging rows and retains failed retirements for retry", async () => {
    findMany.mockResolvedValueOnce([{ id: "expired" }]).mockResolvedValueOnce([{ userId: auth.userId, id: "retired" }]);
    remove.mockResolvedValueOnce({ error: { message: "Unavailable" } });
    expect(await cleanupAccountAvatars()).toEqual({ removed: 0, pending: 1 });
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["expired"] }, state: "STAGED" }, data: { state: "RETIRED" },
    });
    expect(deleteMany).not.toHaveBeenCalled();
  });
});
