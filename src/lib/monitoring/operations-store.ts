import { OutboxStatus } from "@prisma/client";

import { prisma } from "@/lib/prisma/client";
import { MAINTENANCE_JOB_NAME, type OperationsSnapshot } from "./operations-contract";
import { isTrafficMonitoringEnabled } from "./traffic-store";

export async function readOperationsSnapshot(): Promise<OperationsSnapshot> {
  const collectorEnabled = isTrafficMonitoringEnabled();

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL statement_timeout = '750ms'`;
    const started = performance.now();
    const [database] = await tx.$queryRaw<Array<{ trafficTable: boolean }>>`
      SELECT to_regclass('traffic_minutes') IS NOT NULL AS "trafficTable"
    `;
    const databaseQueryMs = Math.round(performance.now() - started);
    const latestRun = await tx.maintenanceRun.findFirst({
      where: { jobName: MAINTENANCE_JOB_NAME },
      orderBy: { runKey: "desc" },
      select: { status: true, startedAt: true, completedAt: true, failedAt: true },
    });
    const notifications = await tx.outboxMessage.groupBy({
      by: ["status"],
      where: { status: { in: [OutboxStatus.FAILED, OutboxStatus.DEAD_LETTER] } },
      _count: { _all: true },
    });

    return {
      checkedAt: new Date().toISOString(),
      databaseQueryMs,
      collector: !collectorEnabled ? "disabled" : database.trafficTable ? "storage-ready" : "storage-missing",
      maintenance: latestRun ? {
        status: latestRun.status,
        startedAt: latestRun.startedAt.toISOString(),
        finishedAt: (latestRun.completedAt ?? latestRun.failedAt)?.toISOString() ?? null,
      } : null,
      notificationRecovery: {
        failed: notifications.find(({ status }) => status === OutboxStatus.FAILED)?._count._all ?? 0,
        deadLetter: notifications.find(({ status }) => status === OutboxStatus.DEAD_LETTER)?._count._all ?? 0,
      },
    };
  }, { maxWait: 400, timeout: 2500 });
}
