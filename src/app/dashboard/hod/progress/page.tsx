import { DepartmentProgressTables } from "@/components/progress/department-progress-tables";
import { getServerDashboardContext } from "@/lib/dashboard/server";
import {
  listDepartmentProgressTable,
  PROGRESS_TABLES,
} from "@/lib/progress/department-tables";

export default async function HodProgressPage() {
  const { auth } = await getServerDashboardContext("hod");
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
        <h1 className="dashboard-page-title">Department progress</h1>
        <p className="mt-2 text-muted-foreground">
          Four fixed tables derived from milestone records.
        </p>
      </div>
      <DepartmentProgressTables tables={tables} />
    </div>
  );
}
