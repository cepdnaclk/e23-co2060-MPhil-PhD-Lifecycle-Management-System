import {
  CompletionStatus,
  GraduationStatus,
  MilestoneStatus,
  Prisma,
  ProgramType,
  StudyMode,
  UserRole,
} from "@prisma/client";
import { z } from "zod";

import { appendLifecycleEvent, LIFECYCLE_EVENT } from "@/lib/audit/lifecycle";
import { prisma } from "@/lib/prisma/client";
import { progressGroupFilterSchema, type ProgressGroupFilters } from "@/lib/progress/department-table-filters";
import type { AuthenticatedUserContext } from "@/types/auth";

export const PROGRESS_TABLES = [
  { programType: ProgramType.MPHIL, studyMode: StudyMode.FULL_TIME, milestoneCount: 4 },
  { programType: ProgramType.MPHIL, studyMode: StudyMode.PART_TIME, milestoneCount: 6 },
  { programType: ProgramType.PHD, studyMode: StudyMode.FULL_TIME, milestoneCount: 6 },
  { programType: ProgramType.PHD, studyMode: StudyMode.PART_TIME, milestoneCount: 9 },
] as const;

const PROGRESS_TABLE_PAGE_SIZE = 25;

export const progressTableFilterSchema = progressGroupFilterSchema.extend({
  programType: z.nativeEnum(ProgramType),
  studyMode: z.nativeEnum(StudyMode),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(PROGRESS_TABLE_PAGE_SIZE),
});

export type ProgressTableFilters = z.infer<typeof progressTableFilterSchema>;

export class DepartmentProgressTableError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "DepartmentProgressTableError";
    this.status = status;
  }
}

function assertProgressTableRole(auth: AuthenticatedUserContext) {
  if (
    auth.role !== UserRole.ADMINISTRATOR &&
    auth.role !== UserRole.HOD &&
    auth.role !== UserRole.SUPERVISOR
  ) {
    throw new DepartmentProgressTableError(
      "Department progress tables are restricted to authorized staff.",
      403,
    );
  }
}

function buildWhere(
  filters: ProgressGroupFilters & Pick<ProgressTableFilters, "programType" | "studyMode">,
  auth: AuthenticatedUserContext,
  referenceDate: Date,
): Prisma.StudentWhereInput {
  const year = Number(filters.enrollmentYear);
  const overdueMilestone = { dueDate: { lt: referenceDate }, status: { notIn: completedStatuses } };
  return {
    programType: filters.programType,
    studyMode: filters.studyMode,
    isArchived: false,
    academicStatus: filters.academicStatus,
    ...(filters.enrollmentYear && {
      enrollmentDate: {
        gte: new Date(Date.UTC(year, 0, 1)),
        lt: new Date(Date.UTC(year + 1, 0, 1)),
      },
    }),
    ...(filters.lifecycleStage && { AND: [whereLifecycleStage(filters.lifecycleStage)] }),
    ...(filters.overdue && {
      milestones: filters.overdue === "OVERDUE" ? { some: overdueMilestone } : { none: overdueMilestone },
    }),
    ...(filters.query
      ? {
          OR: [
            { id: { contains: filters.query, mode: Prisma.QueryMode.insensitive } },
            {
              user: {
                displayName: {
                  contains: filters.query,
                  mode: Prisma.QueryMode.insensitive,
                },
              },
            },
          ],
        }
      : {}),
    ...(auth.role === UserRole.SUPERVISOR
      ? {
          supervisorAssignments: {
            some: {
              supervisorUserId: auth.userId,
              effectiveTo: null,
            },
          },
        }
      : {}),
  };
}

const completedStatuses: MilestoneStatus[] = [
  MilestoneStatus.APPROVED,
  MilestoneStatus.WAIVED,
];

function whereLifecycleStage(stage: NonNullable<ProgressGroupFilters["lifecycleStage"]>): Prisma.StudentWhereInput {
  const graduation = { status: GraduationStatus.GRADUATED };
  const completion = { status: CompletionStatus.COMPLETED };
  const thesis = { isArchived: false };
  const completedMilestone = { status: { in: completedStatuses } };
  const beforeGraduation: Prisma.StudentWhereInput = {
    OR: [{ graduationRecord: { is: null } }, { graduationRecord: { isNot: graduation } }],
  };
  const beforeCompletion: Prisma.StudentWhereInput = {
    OR: [{ programmeCompletion: { is: null } }, { programmeCompletion: { isNot: completion } }],
  };
  const beforeExamination: Prisma.StudentWhereInput = { theses: { none: thesis } };

  switch (stage) {
    case "GRADUATED": return { graduationRecord: { is: graduation } };
    case "COMPLETED": return { AND: [beforeGraduation, { programmeCompletion: { is: completion } }] };
    case "THESIS_EXAMINATION": return { AND: [beforeGraduation, beforeCompletion, { theses: { some: thesis } }] };
    case "PROGRESS": return { AND: [beforeGraduation, beforeCompletion, beforeExamination, { milestones: { some: completedMilestone } }] };
    case "ADMITTED": return { AND: [beforeGraduation, beforeCompletion, beforeExamination, { milestones: { none: completedMilestone } }] };
  }
}

function lifecycleStage(student: {
  graduationRecord: { status: string } | null;
  programmeCompletion: { status: string } | null;
  theses: Array<{ status: string }>;
  milestones: Array<{ status: MilestoneStatus }>;
}): NonNullable<ProgressGroupFilters["lifecycleStage"]> {
  if (student.graduationRecord?.status === GraduationStatus.GRADUATED) return "GRADUATED";
  if (student.programmeCompletion?.status === CompletionStatus.COMPLETED) return "COMPLETED";
  if (student.theses.length > 0) return "THESIS_EXAMINATION";
  if (student.milestones.some((milestone) => completedStatuses.includes(milestone.status))) {
    return "PROGRESS";
  }
  return "ADMITTED";
}

function findProgressStudents(
  where: Prisma.StudentWhereInput,
  pagination?: { skip?: number; take: number },
) {
  return prisma.student.findMany({
    where,
    orderBy: [{ enrollmentDate: "asc" }, { id: "asc" }],
    ...pagination,
    select: {
      id: true,
      programType: true,
      studyMode: true,
      academicStatus: true,
      enrollmentDate: true,
      expectedCompletionDate: true,
      user: { select: { displayName: true } },
      milestones: {
        orderBy: { sequenceNumber: "asc" },
        select: {
          sequenceNumber: true,
          dueDate: true,
          status: true,
        },
      },
      supervisorAssignments: {
        where: { isPrimary: true, effectiveTo: null },
        take: 1,
        select: {
          supervisor: { select: { user: { select: { displayName: true } } } },
        },
      },
      theses: {
        where: { isArchived: false },
        orderBy: { updatedAt: "desc" },
        take: 1,
        select: { status: true },
      },
      programmeCompletion: { select: { status: true } },
      graduationRecord: { select: { status: true } },
    },
  });
}

function buildProgressRows(
  students: Awaited<ReturnType<typeof findProgressStudents>>,
  referenceDate: Date,
) {
  return students.map((student) => {
    const openMilestones = student.milestones.filter(
      (milestone) => !completedStatuses.includes(milestone.status),
    );
    return {
      studentId: student.id,
      studentName: student.user.displayName,
      programme: student.programType,
      studyMode: student.studyMode,
      enrollmentDate: student.enrollmentDate,
      expectedCompletionDate: student.expectedCompletionDate,
      primarySupervisor:
        student.supervisorAssignments[0]?.supervisor.user.displayName ?? "Unassigned",
      milestones: Object.fromEntries(
        student.milestones.map((milestone) => [
          `M${milestone.sequenceNumber}`,
          completedStatuses.includes(milestone.status) ? "COMPLETED" : "DUE",
        ]),
      ),
      nextDueDate: openMilestones[0]?.dueDate ?? null,
      overdueCount: openMilestones.filter(
        (milestone) => milestone.dueDate < referenceDate,
      ).length,
      currentLifecycleStage: lifecycleStage(student),
      academicStatus: student.academicStatus,
      profileUrl: `/dashboard/students/${student.id}`,
    };
  });
}

export async function listDepartmentProgressTable(
  input: unknown,
  auth: AuthenticatedUserContext,
  referenceDate = new Date(),
) {
  const parsed = progressTableFilterSchema.safeParse(input);
  if (!parsed.success) {
    throw new DepartmentProgressTableError(
      parsed.error.issues[0]?.message ?? "Invalid progress table filters.",
    );
  }
  assertProgressTableRole(auth);
  const { page, limit } = parsed.data;
  const where = buildWhere(parsed.data, auth, referenceDate);
  const [students, total] = await prisma.$transaction([
    findProgressStudents(where, { skip: (page - 1) * limit, take: limit }),
    prisma.student.count({ where }),
  ]);
  return {
    filters: parsed.data,
    rows: buildProgressRows(students, referenceDate),
    pagination: {
      page,
      limit,
      total,
      pageCount: Math.ceil(total / limit),
    },
  };
}

export async function listDepartmentProgressTables(
  filters: ProgressGroupFilters,
  auth: AuthenticatedUserContext,
  referenceDate = new Date(),
) {
  assertProgressTableRole(auth);
  const cohortScopes = PROGRESS_TABLES.map((table) => buildWhere({ ...table, ...filters }, auth, referenceDate));
  // Batch all four cohorts into one connection, including the filtered totals.
  const [totals, ...studentsByCohort] = await prisma.$transaction([
    prisma.student.groupBy({
      by: ["programType", "studyMode"],
      where: { OR: cohortScopes },
      _count: { _all: true },
    }),
    ...cohortScopes.map((where) => findProgressStudents(where, { take: PROGRESS_TABLE_PAGE_SIZE })),
  ]);
  return PROGRESS_TABLES.map((table, index) => ({
    ...table,
    rows: buildProgressRows(studentsByCohort[index], referenceDate),
    totalRows: totals.find((total) =>
      total.programType === table.programType && total.studyMode === table.studyMode,
    )?._count._all ?? 0,
  }));
}

function csvCell(value: unknown) {
  const raw =
    value instanceof Date
      ? value.toISOString()
      : value === null || value === undefined
        ? ""
        : String(value);
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll("\"", "\"\"")}"` : safe;
}

export async function exportDepartmentProgressTable(
  input: unknown,
  auth: AuthenticatedUserContext,
  referenceDate = new Date(),
) {
  const parsed = progressTableFilterSchema.safeParse(input);
  if (!parsed.success) {
    throw new DepartmentProgressTableError(
      parsed.error.issues[0]?.message ?? "Invalid progress table filters.",
    );
  }
  const definition = PROGRESS_TABLES.find(
    (table) =>
      table.programType === parsed.data.programType &&
      table.studyMode === parsed.data.studyMode,
  );
  if (!definition) {
    throw new DepartmentProgressTableError("Unsupported progress table.");
  }
  assertProgressTableRole(auth);
  const students = await findProgressStudents(buildWhere(parsed.data, auth, referenceDate));
  const rows = buildProgressRows(students, referenceDate);
  const milestoneHeaders = Array.from(
    { length: definition.milestoneCount },
    (_, index) => `M${index + 1}`,
  );
  const header = [
    "student_id",
    "student_name",
    "programme",
    "study_mode",
    "enrollment_date",
    "expected_completion_date",
    "primary_supervisor",
    ...milestoneHeaders,
    "next_due_date",
    "overdue_count",
    "current_lifecycle_stage",
    "academic_status",
  ];
  const body = rows.map((row) =>
    [
      row.studentId,
      row.studentName,
      row.programme,
      row.studyMode,
      row.enrollmentDate,
      row.expectedCompletionDate,
      row.primarySupervisor,
      ...milestoneHeaders.map((milestone) => row.milestones[milestone] ?? "DUE"),
      row.nextDueDate,
      row.overdueCount,
      row.currentLifecycleStage,
      row.academicStatus,
    ]
      .map(csvCell)
      .join(","),
  );

  await appendLifecycleEvent(prisma as never, {
    eventKey: `progress-export:${auth.userId}:${referenceDate.toISOString()}:${parsed.data.programType}:${parsed.data.studyMode}`,
    eventType: LIFECYCLE_EVENT.PROGRESS_TABLE_EXPORTED,
    aggregateType: "DepartmentProgressTable",
    aggregateId: `${parsed.data.programType}:${parsed.data.studyMode}`,
    actorUserId: auth.userId,
    actorRole: auth.role,
    newState: "EXPORTED",
    metadata: {
      rowCount: rows.length,
      query: parsed.data.query ?? null,
      enrollmentYear: parsed.data.enrollmentYear ?? null,
      academicStatus: parsed.data.academicStatus ?? null,
      lifecycleStage: parsed.data.lifecycleStage ?? null,
      overdue: parsed.data.overdue ?? null,
      generatedAt: referenceDate.toISOString(),
    },
  });

  return {
    csv: `\uFEFF${[header.join(","), ...body].join("\r\n")}`,
    rowCount: rows.length,
    generatedAt: referenceDate,
  };
}
