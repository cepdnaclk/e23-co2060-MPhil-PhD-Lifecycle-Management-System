import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";

import {
  Prisma,
  UploadPurpose,
  UploadSessionStatus,
} from "@prisma/client";

import { prisma } from "@/lib/prisma/client";
import {
  applicationDraftRequestSchema,
  applicationDraftSaveSchema,
  type ApplicationDraftSaveInput,
} from "@/lib/applications/schemas";

const PUBLIC_DRAFT_LIFETIME_MS = 24 * 60 * 60 * 1000;
const PUBLIC_DRAFT_REQUEST_LIMIT = 100;
const PUBLIC_DRAFT_CREATION_LIMIT = 20;
const PUBLIC_DRAFT_CREATION_WINDOW_MS = 60 * 60 * 1000;

export class PublicDraftCapabilityError extends Error {
  constructor(
    message: string,
    public readonly status: 400 | 403 | 404 | 409 | 410 | 429 = 403,
  ) {
    super(message);
    this.name = "PublicDraftCapabilityError";
  }
}

function hashCapabilityToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createPublicApplicationDraft() {
  const id = randomUUID();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + PUBLIC_DRAFT_LIFETIME_MS);

  await prisma.uploadSession.create({
    data: {
      id,
      purpose: UploadPurpose.APPLICATION,
      idempotencyKey: `public-application-${id}`,
      capabilityTokenHash: hashCapabilityToken(token),
      expiresAt,
    },
  });

  return { draftId: id, draftToken: token, expiresAt };
}

export async function assertPublicDraftCreationRateLimit(request: Request) {
  const secret =
    process.env.PUBLIC_RATE_LIMIT_SECRET ??
    (process.env.NODE_ENV === "production"
      ? null
      : "local-public-rate-limit-secret");
  if (!secret) {
    throw new PublicDraftCapabilityError(
      "Public draft rate limiting is not configured.",
      429,
    );
  }

  const forwardedFor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const source = `${forwardedFor || "unknown"}|${request.headers.get("user-agent") || "unknown"}`;
  const keyHash = createHmac("sha256", secret).update(source).digest("hex");
  const now = new Date();
  const cutoff = new Date(now.getTime() - PUBLIC_DRAFT_CREATION_WINDOW_MS);
  // A single row lock covers both the start of a window and concurrent increments.
  const consumed = await prisma.$executeRaw`
    INSERT INTO public_request_rate_limits AS previous ("keyHash", "windowStart", "requestCount", "updatedAt")
    VALUES (${keyHash}, ${now}, 1, ${now})
    ON CONFLICT ("keyHash") DO UPDATE SET
      "requestCount" = CASE WHEN previous."windowStart" < ${cutoff} THEN 1 ELSE previous."requestCount" + 1 END,
      "windowStart" = CASE WHEN previous."windowStart" < ${cutoff} THEN ${now} ELSE previous."windowStart" END,
      "updatedAt" = ${now}
    WHERE previous."windowStart" < ${cutoff} OR previous."requestCount" < ${PUBLIC_DRAFT_CREATION_LIMIT}
  `;
  if (consumed !== 1) {
    throw new PublicDraftCapabilityError(
      "Too many public application drafts were created. Try again later.",
      429,
    );
  }
}

export async function requirePublicApplicationDraft(
  draftId: string,
  draftToken: string,
  options: { allowFinalized?: boolean; consumeRequest?: boolean } = {},
): Promise<Prisma.UploadSessionGetPayload<{ include: { files: true } }>> {
  const session = await prisma.uploadSession.findUnique({
    where: { id: draftId },
    include: { files: { where: { status: { not: "REJECTED" } }, orderBy: { ordinal: "asc" } } },
  });

  if (!session || session.purpose !== UploadPurpose.APPLICATION) {
    throw new PublicDraftCapabilityError("Application draft not found.", 404);
  }

  const actualHash = Buffer.from(hashCapabilityToken(draftToken), "hex");
  const expectedHash = Buffer.from(session.capabilityTokenHash ?? "", "hex");
  if (
    actualHash.length !== expectedHash.length ||
    !timingSafeEqual(actualHash, expectedHash)
  ) {
    throw new PublicDraftCapabilityError(
      "Application draft capability is invalid.",
      403,
    );
  }

  if (session.expiresAt <= new Date()) {
    await prisma.uploadSession.updateMany({
      where: { id: session.id, status: UploadSessionStatus.OPEN },
      data: {
        status: UploadSessionStatus.EXPIRED,
        capabilityTokenHash: null,
        result: Prisma.DbNull,
      },
    });
    throw new PublicDraftCapabilityError("Application draft has expired.", 410);
  }

  if (
    session.status === UploadSessionStatus.FINALIZED &&
    options.allowFinalized
  ) {
    return session;
  }

  if (session.status !== UploadSessionStatus.OPEN) {
    throw new PublicDraftCapabilityError(
      "Application draft can no longer be modified.",
      409,
    );
  }

  if (options.consumeRequest !== false) {
    const consumed = await prisma.uploadSession.updateMany({
      where: {
        id: session.id,
        status: UploadSessionStatus.OPEN,
        requestCount: { lt: PUBLIC_DRAFT_REQUEST_LIMIT },
      },
      data: {
        requestCount: { increment: 1 },
        lastRequestAt: new Date(),
      },
    });
    if (consumed.count !== 1) {
      const latest = await requirePublicApplicationDraft(draftId, draftToken, { ...options, consumeRequest: false });
      if (latest.status === UploadSessionStatus.FINALIZED) return latest;
      throw new PublicDraftCapabilityError(
        "Application draft request limit exceeded.",
        429,
      );
    }
  }

  return session;
}

type StoredApplicationDraft = {
  values: ApplicationDraftSaveInput["values"];
  currentStep: number;
  furthestStep: number;
  savedAt: string;
};

function readStoredApplicationDraft(result: unknown): StoredApplicationDraft | null {
  if (!result || typeof result !== "object" || Array.isArray(result)) return null;
  const candidate = (result as Record<string, unknown>).draft;
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return null;

  const draft = candidate as Record<string, unknown>;
  const parsed = applicationDraftSaveSchema.safeParse({
    draftId: "00000000-0000-4000-8000-000000000000",
    draftToken: "validation-only-capability-token-value",
    values: draft.values,
    currentStep: draft.currentStep,
    furthestStep: draft.furthestStep,
  });
  if (!parsed.success || typeof draft.savedAt !== "string") return null;

  return {
    values: parsed.data.values,
    currentStep: parsed.data.currentStep,
    furthestStep: parsed.data.furthestStep,
    savedAt: draft.savedAt,
  };
}

export async function savePublicApplicationDraft(input: unknown) {
  const parsed = applicationDraftSaveSchema.safeParse(input);
  if (!parsed.success) {
    throw new PublicDraftCapabilityError(
      parsed.error.issues[0]?.message ?? "Invalid application draft.",
      400,
    );
  }

  const session = await requirePublicApplicationDraft(
    parsed.data.draftId,
    parsed.data.draftToken,
  );
  const savedAt = new Date().toISOString();
  const draft: StoredApplicationDraft = {
    values: parsed.data.values,
    currentStep: parsed.data.currentStep,
    furthestStep: parsed.data.furthestStep,
    savedAt,
  };

  const saved = await prisma.uploadSession.updateMany({
    where: { id: session.id, status: UploadSessionStatus.OPEN, expiresAt: { gt: new Date() } },
    data: { result: { draft } },
  });

  if (!saved.count) throw new PublicDraftCapabilityError("This draft is no longer editable.", 409);
  return { savedAt, expiresAt: session.expiresAt };
}

export async function loadPublicApplicationDraft(input: unknown) {
  const parsed = applicationDraftRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw new PublicDraftCapabilityError(
      parsed.error.issues[0]?.message ?? "Invalid application draft.",
      400,
    );
  }

  const session = await requirePublicApplicationDraft(
    parsed.data.draftId,
    parsed.data.draftToken,
    { consumeRequest: false, allowFinalized: true },
  );

  if (session.status === UploadSessionStatus.FINALIZED) {
    // A revision uses the same public capability type but has a different receipt.
    const receipt = session.result;
    if (!receipt || typeof receipt !== "object" || Array.isArray(receipt) ||
        !session.finalizedEntityId || receipt.applicationId !== session.finalizedEntityId) {
      throw new PublicDraftCapabilityError("This draft has already been used.", 410);
    }
    return { submitted: { id: session.finalizedEntityId, submittedAt: session.finalizedAt } };
  }
  return {
    draft: readStoredApplicationDraft(session.result),
    documents: session.files
      .map((file) => ({
        ...(file.status === "PENDING" ? { pending: true } : {}),
        fileName: file.fileName,
        storagePath: file.storagePath,
        mimeType: file.actualMimeType ?? file.expectedMimeType,
        sizeBytes: file.actualSizeBytes ?? file.expectedSizeBytes,
      })),
    expiresAt: session.expiresAt,
  };
}
