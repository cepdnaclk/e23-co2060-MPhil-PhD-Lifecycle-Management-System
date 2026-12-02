import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma/client";
import {
  aggregateTraffic,
  emptyTrafficCounts,
  trafficMinuteStart,
  trafficWindowBounds,
} from "./traffic-aggregation";
import {
  LATENCY_BOUNDS_MS,
  RETENTION_MS,
  type TrafficFilters,
  type TrafficGroup,
  type TrafficSnapshot,
} from "./traffic-contract";

export function isTrafficMonitoringEnabled() {
  return process.env.TRAFFIC_MONITORING_ENABLED === "true";
}

export async function recordTrafficResponse(
  group: TrafficGroup,
  status: number,
  durationMs: number,
  completedAt: number,
) {
  const bucketStart = new Date(trafficMinuteStart(completedAt));
  const serverErrors = Number(status >= 500 && status <= 599);
  const rateLimited = Number(status === 429);
  const counts = emptyTrafficCounts().latencyCounts;
  const index = LATENCY_BOUNDS_MS.findIndex((bound) => durationMs <= bound);
  counts[index === -1 ? LATENCY_BOUNDS_MS.length : index] = 1;

  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL statement_timeout = '500ms'`;
    await tx.$executeRaw`
      INSERT INTO "traffic_minutes" AS existing
        ("bucket_start", "route_group", "requests", "server_errors", "rate_limited", "latency_counts", "updated_at")
      VALUES (
        ${bucketStart}, ${group}::"TrafficRouteGroup", 1, ${serverErrors}, ${rateLimited},
        ARRAY[${Prisma.join(counts)}]::integer[], clock_timestamp()
      )
      ON CONFLICT ("bucket_start", "route_group") DO UPDATE SET
        "requests" = existing."requests" + 1,
        "server_errors" = existing."server_errors" + EXCLUDED."server_errors",
        "rate_limited" = existing."rate_limited" + EXCLUDED."rate_limited",
        "latency_counts" = ARRAY(
          SELECT existing."latency_counts"[bin] + EXCLUDED."latency_counts"[bin]
          FROM generate_subscripts(existing."latency_counts", 1) AS bins(bin)
          ORDER BY bin
        ),
        "updated_at" = GREATEST(existing."updated_at", EXCLUDED."updated_at")
    `;
  }, { maxWait: 150, timeout: 800 });
}

export async function readTrafficSnapshot(filters: TrafficFilters): Promise<TrafficSnapshot> {
  if (!isTrafficMonitoringEnabled()) return { state: "disabled" };

  const now = Date.now();
  const { start, end } = trafficWindowBounds(filters, now);
  const [rows, latest] = await prisma.$transaction([
    prisma.trafficMinute.findMany({
      where: { bucketStart: { gte: new Date(start), lt: new Date(end) } },
      select: {
        bucketStart: true,
        group: true,
        requests: true,
        serverErrors: true,
        rateLimited: true,
        latencyCounts: true,
      },
    }),
    prisma.trafficMinute.findFirst({
      where: { updatedAt: { gte: new Date(now - RETENTION_MS) } },
      orderBy: { updatedAt: "desc" },
      select: { updatedAt: true },
    }),
  ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

  return {
    state: "available",
    readAt: new Date().toISOString(),
    lastObservationAt: latest?.updatedAt.toISOString() ?? null,
    ...aggregateTraffic(rows, filters, now),
  };
}

export async function deleteExpiredTraffic(now = Date.now()) {
  const cutoff = new Date(trafficMinuteStart(now - RETENTION_MS));
  return prisma.trafficMinute.deleteMany({ where: { bucketStart: { lt: cutoff } } });
}
