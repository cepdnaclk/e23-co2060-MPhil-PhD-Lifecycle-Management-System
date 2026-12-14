import { requireServerDashboardRole } from "@/lib/dashboard/server";
import { SupervisorStudentProfile } from "@/components/supervisor/supervisor-student-profile";

export default async function SupervisorStudentProfilePage(
  props: {
    params: Promise<{ id: string }>;
  }
) {
  await requireServerDashboardRole("supervisor");

  const params = await props.params;
  return <SupervisorStudentProfile studentId={params.id} />;
}
