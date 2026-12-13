import { requireServerDashboardRole } from "@/lib/dashboard/server";
import { ProposalSubmissionPanel } from "@/components/proposals/proposal-submission-panel";

export default async function StudentProposalPage() {
  await requireServerDashboardRole("student");

  return <ProposalSubmissionPanel />;
}
