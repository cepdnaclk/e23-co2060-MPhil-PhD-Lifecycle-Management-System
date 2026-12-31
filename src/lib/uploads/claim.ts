import { Prisma, UploadFileStatus, UploadSessionStatus } from "@prisma/client";
import type { VerifiedUploadFile } from "@/lib/uploads/verification";

type Writer = Pick<Prisma.TransactionClient, "uploadSession">;

// Run only inside the transaction that writes the documents and FINALIZED receipt.
// No process can leave a committed FINALIZING claim when verification or its worker dies.
export async function claimUpload(
  tx: Writer,
  id: string,
  conflict: Error,
  publicFiles?: VerifiedUploadFile[],
) {
  try {
    await tx.uploadSession.update({
      where: {
        id, status: UploadSessionStatus.OPEN, expiresAt: { gt: new Date() },
        ...(publicFiles && {
          files: { none: { status: { not: "REJECTED" }, id: { notIn: publicFiles.map(file => file.id) } } },
        }),
      },
      data: { status: UploadSessionStatus.FINALIZING, failureReason: null },
      select: { id: true },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      throw conflict;
    }
    throw error;
  }
}

export function verifiedMetadata(file: VerifiedUploadFile) {
  return {
    actualMimeType: file.mimeType,
    actualSizeBytes: file.sizeBytes,
    actualSha256: file.checksumSha256,
    status: UploadFileStatus.VERIFIED,
    malwareScanStatus: file.malwareScanStatus,
    verifiedAt: new Date(),
    rejectionReason: null,
  };
}
