import type { TrafficFilters, TrafficSnapshot } from "./traffic-contract";

export function buildTrafficExport(
  snapshot: Extract<TrafficSnapshot, { state: "available" }>,
  filters: TrafficFilters,
) {
  const header = [
    "interval_start_utc", "interval_minutes", "route_group", "observation",
    "requests", "requests_per_minute", "http_5xx", "http_5xx_rate", "http_429",
    "p95_bucket_limit_ms", "p95_exceeds_limit", "snapshot_read_at_utc",
  ];
  const rows = snapshot.series.map(({ start, counts }) => [
    start,
    snapshot.intervalMinutes,
    filters.group,
    counts ? "recorded" : "missing",
    counts?.requests,
    counts?.requestsPerMinute,
    counts?.serverErrors,
    counts?.errorRate,
    counts?.rateLimited,
    counts?.p95?.limitMs,
    counts?.p95?.overflow,
    snapshot.readAt,
  ]);
  const csv = [header, ...rows].map((row) => row.join(",")).join("\r\n") + "\r\n";
  const date = snapshot.readAt.slice(0, 10);
  return { csv, filename: `pgsms-traffic-${filters.range}-${filters.group.toLowerCase()}-${date}.csv` };
}
