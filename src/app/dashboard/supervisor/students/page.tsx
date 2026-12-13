import { requireServerDashboardRole } from "@/lib/dashboard/server";
import { SupervisorStudentsPanel } from "@/components/supervisor/supervisor-students-panel";

export default async function SupervisorStudentsPage() {
  await requireServerDashboardRole("supervisor");

  return <SupervisorStudentsPanel />;
}
