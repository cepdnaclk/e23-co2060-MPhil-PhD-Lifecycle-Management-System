import { DashboardSummaryClient } from "@/components/dashboard/dashboard-summary-client";
import { accountDisplayName } from "@/lib/account/model";
import { getAccountIdentity } from "@/lib/account/service";
import { getServerDashboardContext } from "@/lib/dashboard/server";
import type { DashboardRole } from "@/types/dashboard";

export async function DashboardHomePage({ role }: { role: DashboardRole }) {
  const { auth, summary } = await getServerDashboardContext(role);
  const identity = await getAccountIdentity(auth).catch(() => null);

  return (
    <div className="space-y-6">
      <DashboardSummaryClient
        role={role}
        initialSummary={summary}
        displayName={identity ? accountDisplayName(identity) : undefined}
      />
    </div>
  );
}
