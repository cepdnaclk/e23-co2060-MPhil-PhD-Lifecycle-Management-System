import { requireServerDashboardRole } from "@/lib/dashboard/server";
import { ProgressReportList } from "@/components/progress-reports/progress-report-list";

export default async function ProgressReportsHistoryPage() {
  await requireServerDashboardRole("student");

  return (
    <div className="flex-1 space-y-4">
      <div>
        <h1 className="dashboard-page-title">Fixed Progress Milestones</h1>
        <p className="mt-2 text-muted-foreground">
          Submit immutable versions against the next programme milestone.
        </p>
      </div>
      <ProgressReportList />
    </div>
  );
}
