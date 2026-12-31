import {
  UploadPurpose,
  UploadSessionStatus,
  UserRole,
} from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma/client", () => ({
  prisma: {
    stagedUploadFile: { findMany: vi.fn(), deleteMany: vi.fn(), updateMany: vi.fn() },
    uploadSession: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}));

vi.mock("@/lib/storage", () => ({
  STORAGE_URL_EXPIRATION_MS: 900_000,
  assertFileUploadConstraints: vi.fn(),
  deleteFile: vi.fn(),
  downloadStorageObject: vi.fn(),
  generateUploadSignedUrl: vi.fn(),
  normalizeStoragePath: vi.fn((path: string) => path),
  sanitizeFileName: vi.fn((name: string) => name),
}));

import { prisma } from "@/lib/prisma/client";
import { deleteFile, downloadStorageObject, generateUploadSignedUrl } from "@/lib/storage";
import {
  cleanupExpiredUploadSessions,
  createStagedUploadSession,
  verifyUploadSessionForFinalize,
} from "@/lib/uploads/sessions";

const auth = {
  uid: "firebase-student-1",
  firebaseUid: "firebase-student-1",
  userId: "user-student-1",
  role: UserRole.STUDENT,
};

describe("staged upload session lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the finalized result for a replayed idempotency key without issuing new upload URLs", async () => {
    vi.mocked(prisma.uploadSession.findUnique).mockResolvedValue({
      id: "session-1",
      ownerUserId: auth.userId,
      purpose: UploadPurpose.PROPOSAL,
      status: UploadSessionStatus.FINALIZED,
      expiresAt: new Date(Date.now() - 1),
      files: [{ fileName: "proposal.pdf", expectedSizeBytes: 100, expectedMimeType: "application/pdf",
        expectedSha256: null, storagePath: "proposals/student-1/staged/file.pdf" }],
    } as never);

    await expect(
      createStagedUploadSession(
        {
          purpose: UploadPurpose.PROPOSAL,
          idempotencyKey: "72910895-0d9f-4f2a-a0d9-c4998b7f0228",
          files: [
            {
              fileName: "proposal.pdf",
              mimeType: "application/pdf",
              sizeBytes: 100,
            },
          ],
        },
        auth,
        "student-1",
      ),
    ).resolves.toMatchObject({
      uploadSessionId: "session-1",
      status: UploadSessionStatus.FINALIZED,
      uploads: [],
    });

    expect(generateUploadSignedUrl).not.toHaveBeenCalled();
    await expect(createStagedUploadSession({
      purpose: UploadPurpose.PROPOSAL,
      idempotencyKey: "72910895-0d9f-4f2a-a0d9-c4998b7f0228",
      files: [{ fileName: "changed.pdf", mimeType: "application/pdf", sizeBytes: 100 }],
    }, auth, "student-1")).rejects.toMatchObject({ status: 409 });
  });

  it("can verify the same open session after a storage interruption without a durable claim", async () => {
    const bytes = Buffer.from("%PDF-1.4\n%%EOF");
    vi.mocked(prisma.uploadSession.findUnique).mockResolvedValue({
      id: "session-1", ownerUserId: auth.userId, purpose: UploadPurpose.PROPOSAL,
      status: UploadSessionStatus.OPEN, expiresAt: new Date(Date.now() + 60000),
      files: [{ id: "file", ordinal: 0, fileName: "proposal.pdf", expectedSizeBytes: bytes.length,
        expectedMimeType: "application/pdf", expectedSha256: null, storagePath: "proposals/student-1/staged/file.pdf" }],
    } as never);
    vi.mocked(downloadStorageObject).mockRejectedValueOnce(new Error("interrupted")).mockResolvedValueOnce(bytes);
    const verify = () => verifyUploadSessionForFinalize("session-1", UploadPurpose.PROPOSAL, auth);
    vi.stubEnv("FILE_SCAN_MODE", "structural");
    try {
      await expect(verify()).rejects.toMatchObject({ status: 503 });
      await expect(verify()).resolves.toMatchObject({ state: "VERIFIED", session: { id: "session-1" } });
      expect(prisma.uploadSession.updateMany).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("retains an unavailable object for a later cleanup attempt", async () => {
    vi.mocked(prisma.uploadSession.findMany).mockResolvedValue([]);
    vi.mocked(prisma.stagedUploadFile.findMany).mockResolvedValue([{ id: "f", storagePath: "proposals/x" }] as never);
    vi.mocked(deleteFile).mockRejectedValueOnce(new Error("offline"));
    await expect(cleanupExpiredUploadSessions()).resolves.toMatchObject({ failedObjectCount: 1 });
    expect(prisma.stagedUploadFile.deleteMany).not.toHaveBeenCalled();
    await expect(cleanupExpiredUploadSessions()).resolves.toMatchObject({ deletedObjectCount: 1 });
  });

  it("expires only unfinished sessions and never selects finalized evidence for deletion", async () => {
    vi.mocked(prisma.uploadSession.findMany).mockResolvedValue([
      {
        id: "session-open",
        files: [{ storagePath: "proposals/student-1/staged/file.pdf" }],
      },
    ] as never);
    vi.mocked(prisma.uploadSession.updateMany).mockResolvedValue({ count: 1 });
    vi.mocked(prisma.stagedUploadFile.findMany).mockResolvedValue([{ id: "f", storagePath: "proposals/student-1/staged/file.pdf" }] as never);
    vi.mocked(deleteFile).mockResolvedValue(undefined);

    await expect(cleanupExpiredUploadSessions()).resolves.toEqual({
      expiredSessionCount: 1,
      deletedObjectCount: 1,
      failedObjectCount: 0,
    });

    expect(prisma.uploadSession.findMany).toHaveBeenCalledWith({
      where: {
        status: {
          in: [UploadSessionStatus.OPEN, UploadSessionStatus.FAILED],
        },
        expiresAt: { lte: expect.any(Date) },
        files: { none: { documentId: { not: null } } },
      },
      select: { id: true },
      orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
      take: 100,
    });
    expect(prisma.uploadSession.updateMany).toHaveBeenCalledBefore(vi.mocked(deleteFile));
    expect(prisma.uploadSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: UploadSessionStatus.EXPIRED,
          capabilityTokenHash: null,
        }),
      }),
    );
  });
});
