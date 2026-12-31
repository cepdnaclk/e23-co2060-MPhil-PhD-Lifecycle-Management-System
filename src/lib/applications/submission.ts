import { claimUpload, verifiedMetadata } from "@/lib/uploads/claim";
import { createHash, randomUUID } from "node:crypto";

import {
  AcademicStatus,
  ApplicationStatus,
  DocumentVerificationStatus,
  DocumentType,
  Prisma,
  RegistrationStatus,
  UploadFileStatus,
  UploadSessionStatus,
  UserRole,
} from "@prisma/client";

import {
  buildWelcomeAccountTemplate,
  buildApplicationSubmittedTemplate,
} from "@/lib/email";
import {
  appendLifecycleEventAndEnqueue,
  LIFECYCLE_EVENT,
} from "@/lib/audit/lifecycle";
import {
  createFirebaseAuthUser,
  deleteFirebaseAuthUser,
  generateFirebasePasswordSetupLink,
  setCustomClaimsForUser,
} from "@/lib/firebase/admin";
import { assertValidApplicationStatusTransition } from "@/lib/prisma/application-status";
import { prisma } from "@/lib/prisma/client";
import { processOutboxMessage } from "@/lib/outbox/service";
import { withSerializableRetry } from "@/lib/prisma/transactions";
import { buildProgrammeSchedule } from "@/lib/programmes/rules";
import type { AuthenticatedUserContext } from "@/types/auth";
import {
  assertApplicationAttachmentConstraints,
  buildApplicationAttachmentStoragePath,
  deleteFile,
  generateUploadSignedUrl,
  getStorageObjectOwnerId,
  normalizeStoragePath,
  sanitizeFileName,
  StorageAccessError,
} from "@/lib/storage";
import {
  PublicDraftCapabilityError,
  requirePublicApplicationDraft,
} from "@/lib/uploads/capabilities";
import {
  assertUploadVerificationConfigured,
  UploadVerificationError,
  verifyStagedUploadFile,
  type VerifiedUploadFile,
} from "@/lib/uploads/verification";

import {
  applicationDocumentDeleteRequestSchema,
  applicationSubmissionSchema,
  applicationUploadRequestSchema,
  applicationUploadVerificationRequestSchema,
  ApplicationDocumentDeleteRequest,
  ApplicationSubmissionInput,
  ApplicationUploadRequest,
  ApplicationUploadVerificationRequest,
} from "@/lib/applications/schemas";

export {
  applicationDocumentDeleteRequestSchema,
  applicationSubmissionSchema,
  applicationUploadRequestSchema,
  applicationUploadVerificationRequestSchema,
};

export class ApplicationSubmissionError extends Error {
  status: 400 | 403 | 404 | 409 | 410 | 413 | 429 | 500 | 503;

  constructor(
    message: string,
    status: 400 | 403 | 404 | 409 | 410 | 413 | 429 | 500 | 503 = 400,
  ) {
    super(message);
    this.name = "ApplicationSubmissionError";
    this.status = status;
  }
}

function buildLoginUrl() {
  return process.env.APP_BASE_URL
    ? `${process.env.APP_BASE_URL.replace(/\/$/, "")}/login`
    : "http://localhost:3000/login";
}

export function assertValidApplicationUploadFile(input: {
  fileName: string;
  contentType: string;
  fileSizeBytes: number;
  draftId: string;
}) {
  const storagePath = buildApplicationAttachmentStoragePath(
    input.draftId,
    input.fileName,
  );

  assertApplicationAttachmentConstraints({
    contentType: input.contentType,
    fileSizeBytes: input.fileSizeBytes,
    path: storagePath,
  });

  return storagePath;
}

export async function createApplicationUploadUrl(
  input: ApplicationUploadRequest,
) {
  const parsed = applicationUploadRequestSchema.safeParse(input);

  if (!parsed.success) {
    throw new ApplicationSubmissionError(
      parsed.error.issues[0]?.message ?? "Invalid upload request.",
      400,
    );
  }

  let stagedFileId: string | null = null;

  try {
    const draft = await requirePublicApplicationDraft(
      parsed.data.draftId,
      parsed.data.draftToken,
    );
    if (draft.files.length >= 10) {
      throw new ApplicationSubmissionError(
        "A maximum of 10 supporting documents can be uploaded.",
        409,
      );
    }
    assertUploadVerificationConfigured();
    const fileId = randomUUID();
    const storagePath = normalizeStoragePath(
      `applications/${draft.id}/staged/${fileId}/${sanitizeFileName(parsed.data.fileName)}`,
    );
    assertApplicationAttachmentConstraints({
      contentType: parsed.data.contentType,
      fileSizeBytes: parsed.data.fileSizeBytes,
      path: storagePath,
    });
    await prisma.uploadSession.update({
      where: { id: draft.id, status: UploadSessionStatus.OPEN, expiresAt: { gt: new Date() } },
      data: {
        lastRequestAt: new Date(),
        files: { create: {
          id: fileId,
          // Rejected files can still occupy an ordinal while storage cleanup is offline.
          ordinal: Math.max(draft.requestCount, ...draft.files.map(({ ordinal }) => ordinal + 1)),
          fileName: parsed.data.fileName,
          expectedMimeType: parsed.data.contentType,
          expectedSizeBytes: parsed.data.fileSizeBytes,
          storagePath,
        } },
      },
    });
    stagedFileId = fileId;
    const signedUrl = await generateUploadSignedUrl(
      storagePath,
      parsed.data.contentType,
    );

    return {
      storagePath,
      signedUrl,
      expiresInMinutes: 15,
    };
  } catch (error) {
    if (stagedFileId) {
      await prisma.stagedUploadFile.deleteMany({
        where: { id: stagedFileId, documentId: null },
      });
    }
    if (error instanceof ApplicationSubmissionError) {
      throw error;
    }
    if (error instanceof PublicDraftCapabilityError) {
      throw new ApplicationSubmissionError(error.message, error.status);
    }
    if (error instanceof StorageAccessError) {
      throw new ApplicationSubmissionError(error.message, error.status);
    }
    if (error instanceof UploadVerificationError) {
      throw new ApplicationSubmissionError(
        "Document safety scanning is temporarily unavailable. Please try again later.",
        503,
      );
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2025"].includes(error.code)) {
      throw new ApplicationSubmissionError("Draft changed. Refresh before uploading again.", 409);
    }

    throw error;
  }
}

async function discardApplicationUpload(id: string, storagePath: string, pendingOnly: boolean) {
  // Detach first. A concurrent document link makes this conditional write lose.
  const detached = await prisma.stagedUploadFile.updateMany({
    where: {
      id, storagePath, documentId: null, uploadSession: { status: UploadSessionStatus.OPEN },
      ...(pendingOnly ? { status: UploadFileStatus.PENDING } : {}),
    },
    data: { status: UploadFileStatus.REJECTED },
  });
  if (detached.count !== 1) return false;
  try {
    await deleteFile(storagePath);
    await prisma.stagedUploadFile.deleteMany({ where: { id, documentId: null, status: UploadFileStatus.REJECTED } });
  } catch {
    console.warn(JSON.stringify({ event: "upload.cleanup_deferred" }));
  }
  return true;
}

export async function verifyApplicationDocument(
  input: ApplicationUploadVerificationRequest,
) {
  const parsed = applicationUploadVerificationRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw new ApplicationSubmissionError(
      parsed.error.issues[0]?.message ?? "Invalid upload verification request.",
      400,
    );
  }

  let stagedFile: Awaited<
    ReturnType<typeof requirePublicApplicationDraft>
  >["files"][number] | null = null;

  try {
    const draft = await requirePublicApplicationDraft(
      parsed.data.draftId,
      parsed.data.draftToken,
    );
    const storagePath = normalizeStoragePath(parsed.data.storagePath);

    if (getStorageObjectOwnerId(storagePath) !== draft.id) {
      throw new ApplicationSubmissionError(
        "Document verification denied for this draft.",
        403,
      );
    }

    stagedFile =
      draft.files.find((candidate) => candidate.storagePath === storagePath) ??
      null;
    if (!stagedFile || stagedFile.documentId) {
      throw new ApplicationSubmissionError(
        "The staged application document was not found.",
        404,
      );
    }

    if (
      stagedFile.status === UploadFileStatus.VERIFIED &&
      stagedFile.actualMimeType &&
      stagedFile.actualSizeBytes
    ) {
      return {
        storagePath: stagedFile.storagePath,
        fileName: stagedFile.fileName,
        mimeType: stagedFile.actualMimeType,
        sizeBytes: stagedFile.actualSizeBytes,
      };
    }
    if (stagedFile.status !== UploadFileStatus.PENDING) {
      throw new ApplicationSubmissionError(
        "This document upload can no longer be verified. Upload the file again.",
        409,
      );
    }

    const verified = await verifyStagedUploadFile(stagedFile);
    await prisma.stagedUploadFile.update({
      where: { id: stagedFile.id, AND: { documentId: null }, status: UploadFileStatus.PENDING, uploadSession: { status: UploadSessionStatus.OPEN } },
      data: {
        actualMimeType: verified.mimeType,
        actualSizeBytes: verified.sizeBytes,
        actualSha256: verified.checksumSha256,
        status: UploadFileStatus.VERIFIED,
        malwareScanStatus: verified.malwareScanStatus,
        verifiedAt: new Date(),
      },
    });

    return {
      storagePath: stagedFile.storagePath,
      fileName: stagedFile.fileName,
      mimeType: verified.mimeType,
      sizeBytes: verified.sizeBytes,
    };
  } catch (error) {
    if (stagedFile && error instanceof UploadVerificationError && !error.unavailable) {
      await discardApplicationUpload(stagedFile.id, stagedFile.storagePath, true);
    }
    if (error instanceof ApplicationSubmissionError) {
      throw error;
    }
    if (error instanceof PublicDraftCapabilityError) {
      throw new ApplicationSubmissionError(error.message, error.status);
    }
    if (error instanceof UploadVerificationError) {
      throw new ApplicationSubmissionError(error.message, error.unavailable ? 503 : 409);
    }
    if (error instanceof StorageAccessError) {
      throw new ApplicationSubmissionError(error.message, error.status);
    }

    throw new ApplicationSubmissionError(
      "Unable to upload the document.",
      500,
    );
  }
}

export async function deleteUploadedApplicationDocument(
  input: ApplicationDocumentDeleteRequest,
) {
  const parsed = applicationDocumentDeleteRequestSchema.safeParse(input);

  if (!parsed.success) {
    throw new ApplicationSubmissionError(
      parsed.error.issues[0]?.message ?? "Invalid document removal request.",
      400,
    );
  }

  try {
    const draft = await requirePublicApplicationDraft(
      parsed.data.draftId,
      parsed.data.draftToken,
    );
    const normalizedStoragePath = normalizeStoragePath(parsed.data.storagePath);

    if (!normalizedStoragePath.startsWith("applications/")) {
      throw new ApplicationSubmissionError(
        "Application documents must be uploaded to the applications directory.",
        400,
      );
    }

    if (getStorageObjectOwnerId(normalizedStoragePath) !== draft.id) {
      throw new ApplicationSubmissionError(
        "Document removal denied for this draft.",
        403,
      );
    }

    const file = draft.files.find((item) => item.storagePath === normalizedStoragePath);
    if (!file || file.documentId || !await discardApplicationUpload(file.id, normalizedStoragePath, false)) {
      throw new ApplicationSubmissionError("This document is no longer removable.", 409);
    }
  } catch (error) {
    if (error instanceof ApplicationSubmissionError) {
      throw error;
    }

    if (error instanceof StorageAccessError) {
      throw new ApplicationSubmissionError(error.message, error.status);
    }
    if (error instanceof PublicDraftCapabilityError) {
      throw new ApplicationSubmissionError(error.message, error.status);
    }

    throw new ApplicationSubmissionError(
      "Unable to remove the document.",
      500,
    );
  }
}

export async function createApplicationSubmission(
  input: ApplicationSubmissionInput,
) {
  const parsed = applicationSubmissionSchema.safeParse(input);

  if (!parsed.success) {
    throw new ApplicationSubmissionError(
      parsed.error.issues[0]?.message ?? "Invalid application submission.",
      400,
    );
  }

  const fingerprint = createHash("sha256").update(JSON.stringify(parsed.data)).digest("hex");
  let draft;
  try {
    draft = await requirePublicApplicationDraft(
      parsed.data.draftId,
      parsed.data.draftToken,
      { allowFinalized: true },
    );
  } catch (error) {
    if (error instanceof PublicDraftCapabilityError) {
      throw new ApplicationSubmissionError(error.message, error.status);
    }
    throw error;
  }

  if (
    draft.status === UploadSessionStatus.FINALIZED &&
    draft.finalizedEntityId
  ) {
    const receipt = draft.result;
    if (!receipt || typeof receipt !== "object" || Array.isArray(receipt) || receipt.applicationId !== draft.finalizedEntityId) {
      throw new ApplicationSubmissionError("This draft was used for another operation.", 409);
    }
    if (receipt.fingerprint && receipt.fingerprint !== fingerprint) {
      throw new ApplicationSubmissionError("This draft was already submitted with different details. Reload to check its receipt.", 409);
    }
    return prisma.application.findUniqueOrThrow({
      where: { id: draft.finalizedEntityId },
      include: { documents: true },
    });
  }

  const verifiedFiles: VerifiedUploadFile[] = [];
  try {
    for (const file of draft.files) {
      const verified =
        file.status === UploadFileStatus.VERIFIED &&
        file.actualMimeType &&
        file.actualSizeBytes &&
        file.actualSha256
          ? {
              id: file.id,
              ordinal: file.ordinal,
              fileName: file.fileName,
              storagePath: file.storagePath,
              mimeType: file.actualMimeType as "application/pdf" | "application/zip",
              sizeBytes: file.actualSizeBytes,
              checksumSha256: file.actualSha256,
              malwareScanStatus: file.malwareScanStatus,
            }
          : await verifyStagedUploadFile(file);
      verifiedFiles.push(verified);
    }

    if (verifiedFiles.length < 1 || verifiedFiles.length > 10) {
      throw new ApplicationSubmissionError(
        "Application drafts require between 1 and 10 verified documents.",
        409,
      );
    }

    const claimedPaths = new Set(
      parsed.data.supportingDocuments.map((document) =>
        normalizeStoragePath(document.storagePath),
      ),
    );
    if (
      claimedPaths.size !== parsed.data.supportingDocuments.length ||
      claimedPaths.size !== verifiedFiles.length ||
      verifiedFiles.some((file) => !claimedPaths.has(file.storagePath))
    ) {
      throw new ApplicationSubmissionError(
        "Application documents do not match the protected draft.",
        409,
      );
    }

    const { applicationId, emailIds } = await withSerializableRetry(async (tx) => {
      await claimUpload(tx, draft.id, new ApplicationSubmissionError("Draft changed or expired. Refresh before retrying.", 409), verifiedFiles);
      const proposedSupervisor = await tx.supervisor.findUnique({
        where: { id: parsed.data.proposedSupervisorId },
        select: { id: true, userId: true, user: { select: { isActive: true, role: true } } },
      });
      if (!proposedSupervisor?.user.isActive || proposedSupervisor.user.role !== UserRole.SUPERVISOR) {
        throw new ApplicationSubmissionError("The selected proposed supervisor is not available.", 409);
      }
      const existingApplication = await tx.application.findFirst({
        where: {
          applicantEmail: parsed.data.applicantEmail,
          status: {
            in: [
              ApplicationStatus.SUBMITTED,
              ApplicationStatus.UNDER_REVIEW,
              ApplicationStatus.ADMITTED,
            ],
          },
          isArchived: false,
        },
        select: { id: true },
      });
      if (existingApplication) {
        throw new ApplicationSubmissionError(
          "An active application already exists for this email address.",
          409,
        );
      }

      const documentIds = verifiedFiles.map(() => randomUUID());
      const proposalVersionId = randomUUID();
      const application = await tx.application.create({
        data: {
          applicantName: parsed.data.applicantName,
          applicantEmail: parsed.data.applicantEmail,
          applicantPhone: parsed.data.applicantPhone,
          supervisor: parsed.data.supervisor,
          researchArea: parsed.data.researchArea,
          statementOfPurpose: parsed.data.statementOfPurpose,
          status: ApplicationStatus.SUBMITTED,
          programType: parsed.data.programType,
          studyMode: parsed.data.studyMode,
          proposalTitle: parsed.data.proposalTitle,
          proposalAbstract: parsed.data.proposalAbstract,
          proposedSupervisorId: proposedSupervisor.id,
          proposedSupervisorUserId: proposedSupervisor.userId,
          proposalVersions: {
            create: {
              id: proposalVersionId,
              versionNumber: 1,
              title: parsed.data.proposalTitle,
              abstract: parsed.data.proposalAbstract,
              isCurrent: true,
            },
          },
          documents: {
            create: verifiedFiles.map((document, index) => ({
              id: documentIds[index],
              documentType: DocumentType.PROPOSAL,
              applicationProposalVersionId: proposalVersionId,
              fileName: document.fileName,
              storagePath: document.storagePath,
              mimeType: document.mimeType,
              sizeBytes: document.sizeBytes,
              checksumSha256: document.checksumSha256,
              verificationStatus: DocumentVerificationStatus.VERIFIED,
              verifiedAt: new Date(),
            })),
          },
        },
        select: { id: true },
      });

      for (const [index, file] of verifiedFiles.entries()) {
        await tx.stagedUploadFile.update({
          where: { id: file.id, uploadSessionId: draft.id, AND: { documentId: null }, status: { not: "REJECTED" } },
          data: { ...verifiedMetadata(file), documentId: documentIds[index] },
        });
      }
      await tx.uploadSession.update({
        where: { id: draft.id },
        data: {
          status: UploadSessionStatus.FINALIZED,
          finalizedAt: new Date(),
          finalizedEntityId: application.id,
          result: { applicationId: application.id, fingerprint },
        },
      });

      const administrators = await tx.user.findMany({
        where: { role: UserRole.ADMINISTRATOR, isActive: true, email: { not: "" } },
        select: { id: true, displayName: true, email: true },
      });
      const { outboxMessages } = await appendLifecycleEventAndEnqueue(
        tx as never,
        {
          eventKey: `application:${application.id}:submitted`,
          eventType: LIFECYCLE_EVENT.APPLICATION_SUBMITTED,
          aggregateType: "Application",
          aggregateId: application.id,
          actorLabel: parsed.data.applicantEmail,
          newState: ApplicationStatus.SUBMITTED,
          metadata: {
            programType: parsed.data.programType,
            studyMode: parsed.data.studyMode,
          },
        },
        [
          {
            eventKey: `application:${application.id}:supervisor-consent:notify:${proposedSupervisor.userId}`,
            recipientId: proposedSupervisor.userId,
            notificationEvent: "APPLICATION_STATUS_CHANGED",
            title: "Proposed supervisor consent requested",
            message: `${parsed.data.applicantName} named you as proposed supervisor for "${parsed.data.proposalTitle}".`,
            actionUrl: "/dashboard/supervisor/applications",
          },
          ...administrators.map((admin) => ({
            eventKey: "application:" + application.id + ":submitted:notify:" + admin.id,
            recipientId: admin.id,
            notificationEvent: "APPLICATION_STATUS_CHANGED" as const,
            payload: {
              email: {
                to: admin.email,
                ...buildApplicationSubmittedTemplate({
                  administratorName: admin.displayName,
                  applicantName: parsed.data.applicantName,
                  applicantEmail: parsed.data.applicantEmail,
                  programTypeLabel: parsed.data.programType,
                  researchArea: parsed.data.researchArea,
                }),
              },
            },
          })),
        ],
      );
      return { applicationId: application.id, emailIds: outboxMessages.slice(1).map(({ id }) => id) };
    });

    const application = await prisma.application.findUniqueOrThrow({
      where: { id: applicationId },
      include: { documents: true },
    });

    await Promise.allSettled(emailIds.map((id) => processOutboxMessage({
      id, workerId: "application:" + randomUUID(),
    })));
    return application;
  } catch (error) {
    if (error instanceof UploadVerificationError) {
      throw new ApplicationSubmissionError(error.message, error.unavailable ? 503 : 409);
    }
    throw error;
  }
}

export async function updateApplicationStatus(
  applicationId: string,
  nextStatus: ApplicationStatus,
) {
  const application = await prisma.application.findUnique({
    where: {
      id: applicationId,
    },
    select: {
      id: true,
      status: true,
      applicantName: true,
      applicantEmail: true,
      programType: true,
      studentId: true,
    },
  });

  if (!application) {
    throw new ApplicationSubmissionError("Application not found.", 404);
  }

  try {
    assertValidApplicationStatusTransition(application.status, nextStatus);
  } catch (error) {
    throw new ApplicationSubmissionError(
      error instanceof Error
        ? error.message
        : "Invalid application status transition.",
      400,
    );
  }

  if (nextStatus === ApplicationStatus.ADMITTED) {
    throw new ApplicationSubmissionError(
      "Admission must be executed through the approved Department admission route.",
      410,
    );
  }

  return prisma.application.update({
    where: { id: applicationId, status: application.status, isArchived: false },
    data: { status: nextStatus },
  });
}

export async function executeApprovedAdmission(
  applicationId: string,
  auth: AuthenticatedUserContext,
) {
  if (auth.role !== UserRole.ADMINISTRATOR) {
    throw new ApplicationSubmissionError(
      "Only the PG Coordinator can execute an approved admission.",
      403,
    );
  }

  const adminProfile = await prisma.administrator?.findUnique({
    where: { userId: auth.userId },
    select: { id: true },
  });

  const application = await prisma.application.findUnique({
    where: { id: applicationId },
    select: {
      id: true,
      applicantName: true,
      applicantEmail: true,
      programType: true,
      studyMode: true,
      departmentDecision: true,
      studentId: true,
      proposedSupervisorId: true,
      proposedSupervisorUserId: true,
    },
  });

  if (!application) {
    throw new ApplicationSubmissionError("Application not found.", 404);
  }

  if (application.departmentDecision !== "APPROVED") {
    throw new ApplicationSubmissionError(
      "HOD approval is required before admission execution.",
      409,
    );
  }

  if (application.studentId) {
    return prisma.application.findUniqueOrThrow({
      where: { id: application.id },
    });
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: application.applicantEmail },
    select: { id: true },
  });

  if (existingUser) {
    throw new ApplicationSubmissionError(
      "This email is already linked to an existing account. Admission cannot create a second Student account; use a different applicant email or resolve the existing account before retrying.",
      409,
    );
  }

  const firebaseUser = await createFirebaseAuthUser({
    email: application.applicantEmail,
    displayName: application.applicantName,
    disabled: false,
  });

  let callbackCompleted = false;
  try {
    const accountSetupUrl = await generateFirebasePasswordSetupLink(
      application.applicantEmail,
      { url: buildLoginUrl() },
    );
    await setCustomClaimsForUser(firebaseUser.uid, UserRole.STUDENT);

    const registrationStartDate = new Date();
    const schedule = buildProgrammeSchedule({
      programType: application.programType,
      studyMode: application.studyMode,
      registrationStartDate,
    });
    const welcome = buildWelcomeAccountTemplate({
      recipientName: application.applicantName,
      roleLabel: "Student",
      accountSetupUrl,
    });

    const welcomeOutboxId = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email: application.applicantEmail,
          displayName: application.applicantName,
          firebaseUid: firebaseUser.uid,
          role: UserRole.STUDENT,
          isActive: true,
        },
      });
      const student = await tx.student.create({
        data: {
          userId: createdUser.id,
          programType: application.programType,
          studyMode: application.studyMode,
          academicStatus: AcademicStatus.ACTIVE,
          enrollmentDate: registrationStartDate,
          expectedCompletionDate: schedule.registrationEndDate,
          milestones: {
            create: schedule.milestones.map((milestone) => ({
              sequenceNumber: milestone.sequenceNumber,
              dueDate: milestone.dueDate,
            })),
          },
        },
      });
      const registration = await tx.registration.create({
        data: {
          studentId: student.id,
          startDate: registrationStartDate,
          expectedCompletionDate: schedule.registrationEndDate,
          status: RegistrationStatus.ACTIVE,
        },
      });

      if (
        application.proposedSupervisorId &&
        application.proposedSupervisorUserId &&
        adminProfile
      ) {
        await tx.supervisorAssignment?.create({
          data: {
            studentId: student.id,
            supervisorId: application.proposedSupervisorId,
            supervisorUserId: application.proposedSupervisorUserId,
            isPrimary: true,
            assignedAt: registrationStartDate,
            effectiveFrom: registrationStartDate,
            assignedBy: adminProfile.id,
          },
        });
      }

      await tx.application.update({
        where: { id: application.id, AND: { studentId: null }, departmentDecision: "APPROVED", isArchived: false },
        data: {
          status: ApplicationStatus.ADMITTED,
          studentId: student.id,
        },
      });
      await tx.admissionExecution.create({
        data: {
          applicationId: application.id,
          executedByUserId: auth.userId,
          studentId: student.id,
          registrationId: registration.id,
        },
      });
      const { outboxMessages } = await appendLifecycleEventAndEnqueue(
        tx as never,
        {
          eventKey: `application:${application.id}:admission-executed`,
          eventType: LIFECYCLE_EVENT.ADMISSION_EXECUTED,
          aggregateType: "Application",
          aggregateId: application.id,
          actorUserId: auth.userId,
          actorRole: auth.role,
          previousState: ApplicationStatus.UNDER_REVIEW,
          newState: ApplicationStatus.ADMITTED,
          metadata: {
            studentId: student.id,
            registrationId: registration.id,
            durationMonths: schedule.rule.durationMonths,
          },
        },
        [
          {
            eventKey: `application:${application.id}:admission-executed:welcome`,
            recipientId: createdUser.id,
            studentId: student.id,
            notificationEvent: "APPLICATION_STATUS_CHANGED",
            title: "Admission executed",
            message: `Your ${application.programType} admission has been executed.`,
            actionUrl: "/dashboard/student",
            payload: {
              email: {
                to: application.applicantEmail,
                ...welcome,
              },
            },
          },
        ],
      );

      callbackCompleted = true;
      return outboxMessages[0]?.id ?? null;
    }, {
      maxWait: 10000,
      timeout: 20000,
    });

    if (welcomeOutboxId) {
      await processOutboxMessage({
        id: welcomeOutboxId,
        workerId: `admission:${application.id}:${randomUUID()}`,
      }).catch(() => {
        console.warn(JSON.stringify({ event: "admission.welcome_deferred" }));
      });
    }

    return prisma.application.findUniqueOrThrow({
      where: { id: application.id },
    });
  } catch (error) {
    // A lost COMMIT acknowledgement must never delete the identity of an admitted student.
    if (!callbackCompleted) {
      await deleteFirebaseAuthUser(firebaseUser.uid).catch(() => {
        console.error(JSON.stringify({ event: "admission.identity_cleanup_failed" }));
      });
    } else {
      console.error(JSON.stringify({ event: "admission.commit_unconfirmed" }));
      throw new ApplicationSubmissionError("Admission could not be confirmed. Check its status before retrying.", 503);
    }
    if (error instanceof ApplicationSubmissionError) throw error;
    throw new ApplicationSubmissionError("Unable to execute admission.", 500);
  }
}
