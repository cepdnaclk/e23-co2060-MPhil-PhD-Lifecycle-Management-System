import { requireServerDashboardRole } from "@/lib/dashboard/server";
import { EthicsApprovalPanel } from "@/components/student/ethics-approval-panel";

export default async function StudentEthicsApprovalPage() {
  await requireServerDashboardRole("student");

  return <EthicsApprovalPanel />;
}
