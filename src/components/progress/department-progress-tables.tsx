import { AcademicStatus, ProgramType, StudyMode } from "@prisma/client";

import { DashboardEmptyState } from "@/components/dashboard/dashboard-empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  getProgressGroupSearchParams,
  PROGRESS_ACADEMIC_STATUS_LABELS,
  PROGRESS_LIFECYCLE_STAGE_LABELS,
  type ProgressGroupFilters,
} from "@/lib/progress/department-table-filters";
import { PROGRESS_TABLES } from "@/lib/progress/department-tables";
import { cn } from "@/lib/utils";

import { DepartmentProgressTabs } from "./department-progress-tabs";

type TableRow = {
  studentId: string;
  studentName: string;
  enrollmentDate: Date;
  expectedCompletionDate: Date | null;
  primarySupervisor: string;
  milestones: Record<string, string>;
  nextDueDate: Date | null;
  overdueCount: number;
  academicStatus: AcademicStatus;
  currentLifecycleStage: keyof typeof PROGRESS_LIFECYCLE_STAGE_LABELS;
};

export function DepartmentProgressTables({
  tables,
  filters = {},
  tabbed = false,
  emptyArtwork = "departmentProgress",
}: {
  tables: Array<{
    programType: ProgramType;
    studyMode: StudyMode;
    rows: TableRow[];
    totalRows?: number;
  }>;
  filters?: ProgressGroupFilters;
  tabbed?: boolean;
  emptyArtwork?: "adminDepartmentProgress" | "departmentProgress";
}) {
  const groupParams = getProgressGroupSearchParams(filters);
  const hasFilters = groupParams.size > 0;
  const panels = tables.map((table) => {
    const definition = PROGRESS_TABLES.find(
      (item) =>
        item.programType === table.programType &&
        item.studyMode === table.studyMode,
    );
    const milestones = Array.from(
      { length: definition?.milestoneCount ?? 0 },
      (_, index) => `M${index + 1}`,
    );
    const exportParams = new URLSearchParams({
      programType: table.programType,
      studyMode: table.studyMode,
      format: "csv",
    });
    groupParams.forEach((value, name) => exportParams.set(name, value));
    const value = `${table.programType}-${table.studyMode}`;
    const titleId = `progress-table-${value}`;
    const programme = table.programType === ProgramType.MPHIL ? "M.Phil." : "Ph.D.";
    const studyMode = table.studyMode === StudyMode.FULL_TIME ? "Full-time" : "Part-time";
    const label = `${programme} ${studyMode}`;

    return {
      value,
      label,
      content: (
        <Card key={value}>
          <CardHeader
            className={cn(
              "flex-row items-start justify-between gap-4",
              tabbed && "flex-wrap space-y-0",
            )}
          >
            <div>
              <CardTitle id={titleId}>{label}</CardTitle>
              <CardDescription>
                Fixed {milestones.length}-milestone Department schedule
              </CardDescription>
              {hasFilters && table.totalRows !== undefined && table.rows.length > 0 && (
                <p className="mt-2 text-sm text-muted-foreground">
                  Showing {table.rows.length} of {table.totalRows} matching students
                </p>
              )}
            </div>
            <Button asChild variant="outline">
              <a href={`/api/progress-tables?${exportParams}`}>Export all filtered rows</a>
            </Button>
          </CardHeader>
          <CardContent
            className="overflow-x-auto focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-ring"
            role="region"
            aria-labelledby={titleId}
            tabIndex={0}
          >
            <table className="w-full min-w-max text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className="sticky left-0 bg-background p-2">Student</th>
                  <th className="p-2">Enrolment</th>
                  <th className="p-2">Expected completion</th>
                  <th className="p-2">Primary Supervisor</th>
                  {milestones.map((milestone) => (
                    <th className="p-2 text-center" key={milestone}>{milestone}</th>
                  ))}
                  <th className="p-2">Next due</th>
                  <th className="p-2">Overdue</th>
                  <th className="p-2">Stage</th>
                  {tabbed && <th className="p-2">Academic status</th>}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row) => (
                  <tr className="border-b" key={row.studentId}>
                    <td className="sticky left-0 bg-background p-2 font-medium">
                      {row.studentName}<span className="block text-xs text-muted-foreground">{row.studentId}</span>
                    </td>
                    <td className="p-2">{new Date(row.enrollmentDate).toLocaleDateString()}</td>
                    <td className="p-2">{row.expectedCompletionDate ? new Date(row.expectedCompletionDate).toLocaleDateString() : "—"}</td>
                    <td className="p-2">{row.primarySupervisor}</td>
                    {milestones.map((milestone) => {
                      const complete = row.milestones[milestone] === "COMPLETED";
                      return (
                        <td className="p-2 text-center" key={milestone}>
                          <span aria-label={`${milestone}: ${complete ? "completed" : "not completed"}`}>
                            {complete ? "✓" : "—"}
                          </span>
                        </td>
                      );
                    })}
                    <td className="p-2">{row.nextDueDate ? new Date(row.nextDueDate).toLocaleDateString() : "—"}</td>
                    <td className="p-2"><Badge variant={row.overdueCount ? "destructive" : "secondary"}>{row.overdueCount}</Badge></td>
                    <td className="p-2">{PROGRESS_LIFECYCLE_STAGE_LABELS[row.currentLifecycleStage]}</td>
                    {tabbed && (
                      <td className="p-2">
                        {row.academicStatus === AcademicStatus.ARCHIVED ? "Archived" : PROGRESS_ACADEMIC_STATUS_LABELS[row.academicStatus]}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
          {table.rows.length === 0 && (
            <DashboardEmptyState
              artwork={emptyArtwork}
              title={hasFilters ? "No students match these filters in this cohort." : "No students in this table."}
              compact={!tabbed}
            />
          )}
        </Card>
      ),
    };
  });

  return tabbed ? (
    <DepartmentProgressTabs panels={panels} />
  ) : (
    <div className="space-y-6">{panels.map(({ content }) => content)}</div>
  );
}
