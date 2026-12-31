import {
  AcademicStatus,
  ApplicationStatus,
  DepartmentDecision,
  ProgramType,
  RegistrationStatus,
  StudyMode,
  UserRole,
} from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/firebase/admin", () => ({
  createFirebaseAuthUser: vi.fn(),
  deleteFirebaseAuthUser: vi.fn(),
  generateFirebasePasswordSetupLink: vi.fn(),
  setCustomClaimsForUser: vi.fn(),
}));

vi.mock("@/lib/outbox/service", () => ({
  enqueueOutboxMessage: vi.fn(async (transaction, input) =>
    transaction.outboxMessage.create({
      data: {
        ...input,
        topic: input.topic ?? "user.notification",
        maxAttempts: 5,
      },
    }),
  ),
  processOutboxMessage: vi.fn().mockResolvedValue({
    claimed: true,
    status: "DELIVERED",
  }),
}));

vi.mock("@/lib/email", () => ({
  buildWelcomeAccountTemplate: vi.fn().mockReturnValue({
    subject: "Account ready",
    html: "<p>Ready</p>",
    text: "Ready",
  }),
  notifyEthicsApprovalSubmittedToAdministrator: vi.fn().mockResolvedValue({ success: true }),
  notifyProposalEvaluationSubmittedToAdministrator: vi.fn().mockResolvedValue({ success: true }),
  notifyApplicationSubmittedToAdministrator: vi.fn().mockResolvedValue({
    success: true,
  }),
  notifyWelcomeAccountCreated: vi.fn().mockResolvedValue({
    success: true,
  }),
}));

vi.mock("@/lib/prisma/client", () => ({
  prisma: {
    application: {
      findUnique: vi.fn(),
      update: vi.fn(),
      findFirst: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
    },
    administrator: {
      findUnique: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

import {
  applicationSubmissionSchema,
  assertValidApplicationUploadFile,
  executeApprovedAdmission,
  updateApplicationStatus,
} from "@/lib/applications/submission";
import {
  createFirebaseAuthUser,
  deleteFirebaseAuthUser,
  generateFirebasePasswordSetupLink,
  setCustomClaimsForUser,
} from "@/lib/firebase/admin";
import { prisma } from "@/lib/prisma/client";
import { processOutboxMessage } from "@/lib/outbox/service";

describe("application submission utilities", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(generateFirebasePasswordSetupLink).mockResolvedValue(
      "https://identity.example/setup-account",
    );
    vi.mocked(deleteFirebaseAuthUser).mockResolvedValue(undefined);
  });

  it("rejects a non-PDF-or-ZIP supporting file", () => {
    expect(() =>
      assertValidApplicationUploadFile({
        draftId: "draft-1",
        fileName: "proposal.docx",
        contentType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        fileSizeBytes: 1024,
      }),
    ).toThrow("Only PDF or ZIP documents are allowed.");
  });

  it("rejects a PDF larger than 10MB", () => {
    expect(() =>
      assertValidApplicationUploadFile({
        draftId: "draft-2",
        fileName: "large.pdf",
        contentType: "application/pdf",
        fileSizeBytes: 11 * 1024 * 1024,
      }),
    ).toThrow("File exceeds the 10MB upload limit.");
  });

  it("rejects a submission schema payload with an oversized uploaded document", () => {
    const result = applicationSubmissionSchema.safeParse({
      draftId: "d8e54622-7149-49e8-95d8-37d2d6206db5",
      draftToken: "a".repeat(43),
      applicantName: "Applicant One",
      applicantEmail: "applicant@example.com",
      applicantPhone: "+94770000000",
      programType: "MPHIL",
      studyMode: "FULL_TIME",
      proposalTitle: "Adaptive learning systems",
      proposalAbstract:
        "A detailed proposal for adaptive learning systems in postgraduate education.",
      proposedSupervisorId: "supervisor-1",
      researchArea: "AI",
      statementOfPurpose:
        "I want to pursue a long-term research problem in adaptive systems for education.",
      supportingDocuments: [
        {
          fileName: "oversized.pdf",
          storagePath: "applications/draft-3/oversized.pdf",
          mimeType: "application/pdf",
          sizeBytes: 11 * 1024 * 1024,
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it("accepts a submission schema payload with multiple PDF/ZIP supporting documents", () => {
    const result = applicationSubmissionSchema.safeParse({
      draftId: "d8e54622-7149-49e8-95d8-37d2d6206db5",
      draftToken: "a".repeat(43),
      applicantName: "Applicant One",
      applicantEmail: "applicant@example.com",
      applicantPhone: "+94770000000",
      programType: "MPHIL",
      studyMode: "FULL_TIME",
      proposalTitle: "Adaptive learning systems",
      proposalAbstract:
        "A detailed proposal for adaptive learning systems in postgraduate education.",
      proposedSupervisorId: "supervisor-1",
      researchArea: "AI",
      statementOfPurpose:
        "I want to pursue a long-term research problem in adaptive systems for education.",
      supportingDocuments: [
        {
          fileName: "cv.pdf",
          storagePath: "applications/draft-4/cv.pdf",
          mimeType: "application/pdf",
          sizeBytes: 1024,
        },
        {
          fileName: "transcript.pdf",
          storagePath: "applications/draft-4/transcript.pdf",
          mimeType: "application/pdf",
          sizeBytes: 2048,
        },
      ],
    });

    expect(result.success).toBe(true);
  });

  it("blocks an illegal REJECTED to SUBMITTED transition with a 400 error", async () => {
    vi.mocked(prisma.application.findUnique).mockResolvedValue({
      id: "application-1",
      status: ApplicationStatus.REJECTED,
    } as never);

    await expect(
      updateApplicationStatus("application-1", ApplicationStatus.SUBMITTED),
    ).rejects.toMatchObject({
      status: 400,
      message: "Invalid application status transition: REJECTED -> SUBMITTED",
    });
  });

  it("blocks the retired generic admission mutation before provisioning", async () => {
    vi.mocked(prisma.application.findUnique).mockResolvedValue({
      id: "application-admit-1",
      status: ApplicationStatus.UNDER_REVIEW,
      applicantName: "Applicant Admit",
      applicantEmail: "admit@example.com",
      programType: ProgramType.MPHIL,
      studentId: null,
    } as never);
    await expect(
      updateApplicationStatus("application-admit-1", ApplicationStatus.ADMITTED),
    ).rejects.toMatchObject({
      status: 410,
      message:
        "Admission must be executed through the approved Department admission route.",
    });

    expect(createFirebaseAuthUser).not.toHaveBeenCalled();
  });

  it("explains when an approved admission conflicts with an existing account", async () => {
    vi.mocked(prisma.administrator.findUnique).mockResolvedValue({
      id: "admin-profile-1",
      userId: "admin-user-1",
    } as never);
    vi.mocked(prisma.application.findUnique).mockResolvedValue({
      id: "application-admit-conflict",
      applicantName: "Existing Student",
      applicantEmail: "existing@example.com",
      programType: ProgramType.MPHIL,
      studyMode: StudyMode.FULL_TIME,
      departmentDecision: DepartmentDecision.APPROVED,
      studentId: null,
      proposedSupervisorId: "sup-profile-1",
      proposedSupervisorUserId: "sup-user-1",
    } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: "existing-user-1",
    } as never);

    await expect(
      executeApprovedAdmission(
        "application-admit-conflict",
        {
          uid: "firebase-admin",
          userId: "admin-user-1",
          firebaseUid: "firebase-admin",
          role: UserRole.ADMINISTRATOR,
        },
      ),
    ).rejects.toMatchObject({
      status: 409,
      message:
        "This email is already linked to an existing account. Admission cannot create a second Student account; use a different applicant email or resolve the existing account before retrying.",
    });

    expect(createFirebaseAuthUser).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each([false, true])("preserves the admitted identity and registration when lost acknowledgement is %s", async (lostAck) => {
    vi.mocked(prisma.administrator.findUnique).mockResolvedValue({
      id: "admin-profile-1",
      userId: "admin-user-1",
    } as never);
    vi.mocked(prisma.application.findUnique)
      .mockResolvedValueOnce({
        id: "application-admit-2",
        status: ApplicationStatus.UNDER_REVIEW,
        applicantName: "Applicant Success",
        applicantEmail: "success@example.com",
        programType: ProgramType.PHD,
        studyMode: StudyMode.PART_TIME,
        departmentDecision: DepartmentDecision.APPROVED,
        studentId: null,
        proposedSupervisorId: "sup-profile-1",
        proposedSupervisorUserId: "sup-user-1",
      } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null as never);
    vi.mocked(createFirebaseAuthUser).mockResolvedValue({
      uid: "firebase-student-2",
    } as never);
    vi.mocked(setCustomClaimsForUser).mockResolvedValue(undefined);
    vi.mocked(prisma.$transaction).mockImplementation(async (callback) => {
      const tx = {
        user: {
          create: vi.fn().mockResolvedValue({
            id: "user-student-2",
            email: "success@example.com",
            displayName: "Applicant Success",
            role: UserRole.STUDENT,
            isActive: true,
            firebaseUid: "firebase-student-2",
          }),
        },
        student: {
          create: vi.fn().mockResolvedValue({
            id: "student-2",
            academicStatus: AcademicStatus.ACTIVE,
            programType: ProgramType.PHD,
          }),
        },
        registration: {
          create: vi.fn().mockResolvedValue({
            id: "registration-2",
            status: RegistrationStatus.ACTIVE,
          }),
        },
        supervisorAssignment: {
          create: vi.fn().mockResolvedValue({
            id: "assignment-2",
          }),
        },
        application: {
          update: vi.fn().mockResolvedValue({
            id: "application-admit-2",
            status: ApplicationStatus.ADMITTED,
            studentId: "student-2",
          }),
        },
        admissionExecution: {
          create: vi.fn().mockResolvedValue({ id: "execution-2" }),
        },
        lifecycleAuditEvent: {
          create: vi.fn().mockResolvedValue({ id: "audit-2" }),
        },
        outboxMessage: {
          create: vi.fn().mockResolvedValue({ id: "outbox-2" }),
        },
      };

      const result = await callback(tx as never);

      expect(tx.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            role: UserRole.STUDENT,
            firebaseUid: "firebase-student-2",
          }),
        }),
      );
      expect(tx.student.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: "user-student-2",
            academicStatus: AcademicStatus.ACTIVE,
            programType: ProgramType.PHD,
            studyMode: StudyMode.PART_TIME,
            milestones: {
              create: expect.arrayContaining([
                expect.objectContaining({ sequenceNumber: 9 }),
              ]),
            },
          }),
        }),
      );
      expect(tx.registration.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            studentId: "student-2",
            status: RegistrationStatus.ACTIVE,
            expectedCompletionDate: expect.any(Date),
          }),
        }),
      );
      expect(tx.supervisorAssignment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            studentId: "student-2",
            supervisorId: "sup-profile-1",
            supervisorUserId: "sup-user-1",
            isPrimary: true,
            assignedBy: "admin-profile-1",
          }),
        }),
      );

      if (lostAck) throw new Error("lost commit acknowledgement");
      return result;
    });
    vi.mocked(prisma.application.findUniqueOrThrow).mockResolvedValue({
      id: "application-admit-2",
      status: ApplicationStatus.ADMITTED,
      studentId: "student-2",
    } as never);

    const admission = executeApprovedAdmission(
      "application-admit-2",
      {
        uid: "firebase-admin",
        userId: "admin-user-1",
        firebaseUid: "firebase-admin",
        role: UserRole.ADMINISTRATOR,
      },
    );

    if (lostAck) {
      await expect(admission).rejects.toMatchObject({ status: 503 });
      expect(deleteFirebaseAuthUser).not.toHaveBeenCalled();
      return;
    }
    const result = await admission;
    expect(result).toMatchObject({
      id: "application-admit-2",
      status: ApplicationStatus.ADMITTED,
    });
    expect(createFirebaseAuthUser).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "success@example.com",
        displayName: "Applicant Success",
      }),
    );
    expect(vi.mocked(createFirebaseAuthUser).mock.calls[0]?.[0]).not.toHaveProperty(
      "password",
    );
    expect(processOutboxMessage).toHaveBeenCalledWith({
      id: "outbox-2",
      workerId: expect.stringMatching(/^admission:application-admit-2:/),
    });
  });
});
