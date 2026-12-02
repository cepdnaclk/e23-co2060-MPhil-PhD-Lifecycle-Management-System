import type { Metadata } from "next";

import { TrafficMonitoringPanel } from "@/components/admin/traffic-monitoring-panel";
import { requireServerDashboardRole } from "@/lib/dashboard/server";

export const metadata: Metadata = { title: "Traffic Monitoring" };
export const dynamic = "force-dynamic";

export default async function AdminMonitoringPage() {
  await requireServerDashboardRole("admin");
  return <TrafficMonitoringPanel />;
}
