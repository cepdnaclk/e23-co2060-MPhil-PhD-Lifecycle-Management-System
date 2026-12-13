import { requireServerDashboardRole } from "@/lib/dashboard/server";
import { SupervisorAssignmentPanel } from "@/components/admin/supervisor-assignment-panel";

export default async function AdminSupervisorAssignmentPage() {
  await requireServerDashboardRole("admin");

  return (
    <div className="space-y-8">
      <SupervisorAssignmentPanel />
    </div>
  );
}
