import { AcademicStatus } from "@prisma/client";
import { z } from "zod";

export const PROGRESS_TABLE_QUERY_MAX_LENGTH = 200;

export const PROGRESS_LIFECYCLE_STAGE_LABELS = {
  ADMITTED: "Admitted",
  PROGRESS: "In progress",
  THESIS_EXAMINATION: "Thesis examination",
  COMPLETED: "Completed",
  GRADUATED: "Graduated",
} as const;

const academicStatusSchema = z.enum(AcademicStatus).exclude([AcademicStatus.ARCHIVED]);

export const PROGRESS_ACADEMIC_STATUS_LABELS = {
  ACTIVE: "Active",
  UNDER_REVIEW: "Under review",
  COMPLETED: "Completed",
  GRADUATED: "Graduated",
  FAILED: "Failed",
} satisfies Record<z.infer<typeof academicStatusSchema>, string>;

export const PROGRESS_OVERDUE_LABELS = {
  OVERDUE: "Has overdue milestones",
  NO_OVERDUE: "No overdue milestones",
} as const;

export const progressGroupFilterSchema = z.object({
  query: z.string().trim().max(PROGRESS_TABLE_QUERY_MAX_LENGTH).optional(),
  enrollmentYear: z.string().regex(/^[1-9]\d{3}$/, "Enter a four-digit enrolment year.").optional(),
  academicStatus: academicStatusSchema.optional(),
  lifecycleStage: z.enum(Object.keys(PROGRESS_LIFECYCLE_STAGE_LABELS) as Array<keyof typeof PROGRESS_LIFECYCLE_STAGE_LABELS>).optional(),
  overdue: z.enum(["OVERDUE", "NO_OVERDUE"]).optional(),
});

export type ProgressGroupFilters = z.infer<typeof progressGroupFilterSchema>;

const filterNames = progressGroupFilterSchema.keyof().options;

export function readProgressGroupFilterParams(params: URLSearchParams) {
  return Object.fromEntries(filterNames.map((name) => [name, params.get(name) || undefined]));
}

export function parseProgressGroupPageFilters(params: Record<string, string | string[] | undefined>) {
  const entries = filterNames.flatMap((name) => {
    const param = params[name];
    const raw = Array.isArray(param) ? param[0] : param;
    const result = progressGroupFilterSchema.shape[name].safeParse(raw || undefined);
    return result.success && result.data ? [[name, result.data] as const] : [];
  });
  return Object.fromEntries(entries) as ProgressGroupFilters;
}

export function getProgressGroupSearchParams(filters: ProgressGroupFilters) {
  const params = new URLSearchParams();
  for (const name of filterNames) {
    const value = filters[name];
    if (value) params.set(name, value);
  }
  return params;
}
