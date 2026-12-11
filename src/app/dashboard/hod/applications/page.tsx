import { DepartmentDecision } from "@prisma/client";

import { HodApplicationDecisionPanel } from "@/components/hod/department-decision-panels";
import { getServerDashboardContext } from "@/lib/dashboard/server";
import { prisma } from "@/lib/prisma/client";

export default async function HodApplicationsPage() {
  await getServerDashboardContext("hod");
  const applications = await prisma.application.findMany({
    where: { departmentDecision: DepartmentDecision.PENDING, isArchived: false },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      applicantName: true,
      programType: true,
      studyMode: true,
      proposalTitle: true,
      supervisorConsentStatus: true,
      proposalReviewerAssignments: {
        where: {
          proposalVersion: { isCurrent: true },
        },
        select: { id: true, status: true },
      },
    },
  });

  return (
    <div className="space-y-6">
      <div><h1 className="dashboard-page-title">Admission decisions</h1><p className="mt-2 text-muted-foreground">Decide after supervisor consent and, when reviews are assigned, after all of them are complete.</p></div>
      <HodApplicationDecisionPanel applications={applications.map((application) => ({
        ...application,
        programType: application.programType,
        studyMode: application.studyMode,
        supervisorConsentStatus: application.supervisorConsentStatus,
        completedReviews: application.proposalReviewerAssignments.filter(
          (assignment) => assignment.status === "COMPLETED",
        ).length,
        totalReviews: application.proposalReviewerAssignments.length,
      }))} />
    </div>
  );
}
