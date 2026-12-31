import { ThesisStatus, VivaOutcome } from "@prisma/client";

import { randomUUID } from "node:crypto";
import { appendLifecycleEventAndEnqueue, LIFECYCLE_EVENT } from "@/lib/audit/lifecycle";
import { buildVivaScheduledTemplate } from "@/lib/email";
import { processOutboxMessage } from "@/lib/outbox/service";
import { withSerializableRetry } from "@/lib/prisma/transactions";
import { prisma } from "@/lib/prisma/client";
import { getCurrentThesisDownloadUrl, ThesisVersionError } from "@/lib/theses/versions";
import {
  scheduleVivaSchema,
} from "@/lib/vivas/schemas";
import type { AuthenticatedUserContext } from "@/types/auth";
export { scheduleVivaSchema };

export class VivaWorkflowError extends Error {
  status: 400 | 403 | 404 | 409 | 500;

  constructor(message: string, status: 400 | 403 | 404 | 409 | 500 = 400) {
    super(message);
    this.name = "VivaWorkflowError";
    this.status = status;
  }
}

type VivaExaminerRecord = {
  id: string;
  thesisId: string;
  outcome: VivaOutcome | null;
  thesis: {
    id: string;
    title: string;
    abstract: string;
    status: ThesisStatus;
    student: {
      id: string;
      user: {
        displayName: string;
        email: string;
      };
    };
    examinerAssignments: Array<{
      examinerId: string;
      examinerUserId: string;
      status: string;
    }>;
  };
};

type ExaminerContext = {
  id: string;
  userId: string;
};

async function requireExaminerContext(
  auth: AuthenticatedUserContext,
): Promise<ExaminerContext> {
  const examiner = await prisma.examiner.findUnique({
    where: {
      userId: auth.userId,
    },
    select: {
      id: true,
      userId: true,
    },
  });

  if (!examiner) {
    throw new VivaWorkflowError("Examiner profile not found.", 404);
  }

  return examiner;
}

async function requireVivaRecord(vivaId: string): Promise<VivaExaminerRecord> {
  const viva = await prisma.viva.findUnique({
    where: {
      id: vivaId,
    },
    select: {
      id: true,
      thesisId: true,
      outcome: true,
      thesis: {
        select: {
          id: true,
          title: true,
          abstract: true,
          status: true,
          student: {
            select: {
              id: true,
              user: {
                select: {
                  displayName: true,
                  email: true,
                },
              },
            },
          },
          examinerAssignments: {
            select: {
              examinerId: true,
              examinerUserId: true,
              status: true,
            },
          },
        },
      },
    },
  });

  if (!viva) {
    throw new VivaWorkflowError("Viva record not found.", 404);
  }

  return viva;
}

function assertExaminerAssigned(
  viva: VivaExaminerRecord,
  examiner: ExaminerContext,
) {
  const isAssigned = viva.thesis.examinerAssignments.some(
    (assignment) =>
      (assignment.examinerId === examiner.id ||
        assignment.examinerUserId === examiner.userId) &&
      assignment.status === "ACCEPTED",
  );

  if (!isAssigned) {
    throw new VivaWorkflowError("Viva access denied.", 403);
  }
}

export async function getExaminerVivaWorkspace(
  vivaId: string,
  auth: AuthenticatedUserContext,
) {
  const examiner = await requireExaminerContext(auth);
  const viva = await requireVivaRecord(vivaId);

  assertExaminerAssigned(viva, examiner);

  try {
    const download = await getCurrentThesisDownloadUrl(viva.thesisId, auth);

    return {
      viva: {
        id: viva.id,
        outcome: viva.outcome,
      },
      thesis: {
        id: viva.thesis.id,
        title: viva.thesis.title,
        abstract: viva.thesis.abstract,
        status: viva.thesis.status,
        student: {
          id: viva.thesis.student.id,
          displayName: viva.thesis.student.user.displayName,
          email: viva.thesis.student.user.email,
        },
      },
      download,
      canSubmitRecommendation:
        viva.thesis.status === ThesisStatus.UNDER_EXAMINATION,
    };
  } catch (error) {
    if (error instanceof ThesisVersionError) {
      throw new VivaWorkflowError(error.message, error.status);
    }

    throw error;
  }
}

export async function scheduleViva(
  input: {
    thesisId: string;
    venue: string;
    scheduledDate: string | Date;
  },
  auth: AuthenticatedUserContext,
) {
  if (auth.role !== "ADMINISTRATOR") {
    throw new VivaWorkflowError("Only administrators can schedule vivas.", 403);
  }

  const parsed = scheduleVivaSchema.safeParse(input);

  if (!parsed.success) {
    throw new VivaWorkflowError(
      parsed.error.issues[0]?.message ?? "Invalid schedule viva payload.",
      400,
    );
  }

  const { thesisId, venue, scheduledDate } = parsed.data;

  let observed: number | null | undefined;
  const { viva, messages } = await withSerializableRetry(async (tx) => {
    const thesis = await tx.thesis.findUnique({
      where: { id: thesisId, isArchived: false },
      include: {
        student: {
          include: { user: true },
        },
        examinerAssignments: {
          where: { status: "ACCEPTED", endedAt: null, examiner: { user: { isActive: true, role: "EXAMINER" } } },
          include: {
            examiner: {
              include: { user: true },
            },
          },
        },
      },
    });

    if (!thesis) {
      throw new VivaWorkflowError("Thesis not found.", 404);
    }

    if (thesis.status !== ThesisStatus.UNDER_EXAMINATION) {
      throw new VivaWorkflowError(
        "A viva can only be scheduled if the thesis is UNDER_EXAMINATION.",
        400,
      );
    }

    const prior = await tx.viva.findUnique({ where: { thesisId } });
    if (prior?.outcome || prior?.hodOutcome) throw new VivaWorkflowError("This viva already has an outcome.", 409);
    if (prior && prior.venue === venue && prior.scheduledDate.getTime() === scheduledDate.getTime()) {
      return { viva: prior, messages: [] };
    }
    const version = prior?.updatedAt.getTime() ?? null;
    if (observed !== undefined && version !== observed) {
      throw new VivaWorkflowError("The schedule changed. Refresh before rescheduling.", 409);
    }
    observed = version;
    const viva = await tx.viva.upsert({
      where: { thesisId },
      create: {
        thesisId,
        venue,
        scheduledDate,
      },
      update: {
        venue,
        scheduledDate,
      },
    });
    const eventKey = "viva:" + viva.id + ":schedule:" + randomUUID();
    const recipients = [thesis.student, ...thesis.examinerAssignments.map(a => a.examiner)];
    const { outboxMessages } = await appendLifecycleEventAndEnqueue(tx, {
      eventKey, eventType: LIFECYCLE_EVENT.VIVA_SCHEDULED, aggregateId: viva.id, aggregateType: "Viva",
      actorUserId: auth.userId, actorRole: auth.role,
      previousState: prior?.scheduledDate.toISOString(), newState: scheduledDate.toISOString(),
    }, recipients.map(({ userId, user }) => ({
      eventKey: eventKey + ":notify:" + userId, recipientId: userId, notificationEvent: "VIVA_SCHEDULED",
      title: "Viva scheduled: " + thesis.title,
      message: "A viva has been scheduled at " + venue + " on " + scheduledDate.toLocaleString() + ".",
      payload: { email: { to: user.email, ...buildVivaScheduledTemplate({
        recipientName: user.displayName, thesisTitle: thesis.title, venue, scheduledDate,
      }) } },
    })));
    return { viva, messages: outboxMessages };
  });
  await Promise.allSettled(messages.map(({ id }) => processOutboxMessage({ id, workerId: "viva:" + randomUUID() })));
  return viva;
}

export async function getAdminVivaDetails(
  vivaId: string,
  auth: AuthenticatedUserContext,
) {
  if (auth.role !== "ADMINISTRATOR") {
    throw new VivaWorkflowError("Admin access required.", 403);
  }

  const viva = await prisma.viva.findUnique({
    where: { id: vivaId },
    include: {
      thesis: {
        include: {
          student: {
            include: { user: true },
          },
          examinerAssignments: {
            include: {
              examiner: {
                include: { user: true },
              },
            },
          },
        },
      },
    },
  });

  if (!viva) {
    throw new VivaWorkflowError("Viva record not found.", 404);
  }

  return {
    viva: {
      id: viva.id,
      scheduledDate: viva.scheduledDate,
      venue: viva.venue,
      outcome: viva.outcome,
    },
    thesis: {
      id: viva.thesis.id,
      title: viva.thesis.title,
      status: viva.thesis.status,
    },
    student: {
      id: viva.thesis.student.id,
      displayName: viva.thesis.student.user.displayName,
      email: viva.thesis.student.user.email,
    },
    examiners: viva.thesis.examinerAssignments.map((a) => ({
      id: a.examiner.id,
      displayName: a.examiner.user.displayName,
      email: a.examiner.user.email,
    })),
  };
}
