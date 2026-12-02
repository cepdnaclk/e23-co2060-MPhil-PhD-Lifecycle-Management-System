import type { ReactNode } from "react";

import { DashboardRoleLayout } from "@/components/dashboard/dashboard-role-layout";
import { requireHelpSession } from "@/lib/help/session";
import { mapAppRoleToDashboardRole } from "@/types/dashboard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Help Center | PGSMS", robots: { index: false, follow: false } };

export default async function DashboardHelpLayout({ children }: { children: ReactNode }) {
  const { role, appearance } = await requireHelpSession();
  return (
    <DashboardRoleLayout role={mapAppRoleToDashboardRole(role)} sidebarExpanded={appearance?.sidebarExpanded}>
      {children}
    </DashboardRoleLayout>
  );
}
