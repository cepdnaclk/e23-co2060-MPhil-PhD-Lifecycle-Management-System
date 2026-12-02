import { OutboxRecoveryPanel } from "@/components/admin/outbox-recovery-panel";
import { getServerDashboardContext } from "@/lib/dashboard/server";

export default async function AdminOutboxPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string | string[] }>;
}) {
  await getServerDashboardContext("admin");
  const { status } = await searchParams;
  const initialStatus = status === "FAILED" || status === "DEAD_LETTER" ? status : "ALL";

  return <OutboxRecoveryPanel key={initialStatus} initialStatus={initialStatus} />;
}
