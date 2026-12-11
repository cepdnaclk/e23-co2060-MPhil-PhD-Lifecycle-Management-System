import { DepartmentProgressTables } from "@/components/progress/department-progress-tables";
import { SupervisorProgressReviewPanel } from "@/components/progress-reports/supervisor-progress-review-panel";
import { getServerDashboardContext } from "@/lib/dashboard/server";
import {
  listDepartmentProgressTable,
  PROGRESS_TABLES,
} from "@/lib/progress/department-tables";

export default async function SupervisorProgressPage() {
  const { auth } = await getServerDashboardContext("supervisor");
  const tables = await Promise.all(
    PROGRESS_TABLES.map(async (table) => ({
      ...table,
      rows: (
        await listDepartmentProgressTable(
          {
            programType: table.programType,
            studyMode: table.studyMode,
            page: 1,
            limit: 25,
          },
          auth,
        )
      ).rows,
    })),
  );
  return (
    <div className="space-y-6">
      <div>
        <h1 className="dashboard-page-title">Assigned progress</h1>
        <p className="mt-2 text-muted-foreground">
          Milestones for your currently assigned students.
        </p>
      </div>
      <SupervisorProgressReviewPanel />
      <DepartmentProgressTables tables={tables} />
    </div>
  );
}
