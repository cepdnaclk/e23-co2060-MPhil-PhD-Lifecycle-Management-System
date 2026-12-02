export const TRAFFIC_GROUPS = {
  APPLICATIONS: "Public applications",
  AUTHENTICATION: "Authentication",
  DASHBOARD: "Dashboard summaries",
  LIFECYCLE: "Lifecycle",
} as const;

export type TrafficGroup = keyof typeof TRAFFIC_GROUPS;

export const TRAFFIC_WINDOWS = {
  "1h": { label: "Last hour", minutes: 60, interval: 5 },
  "6h": { label: "Last 6 hours", minutes: 360, interval: 15 },
  "24h": { label: "Last 24 hours", minutes: 1440, interval: 60 },
} as const;

export type TrafficWindow = keyof typeof TRAFFIC_WINDOWS;
export type TrafficFilters = { range: TrafficWindow; group: TrafficGroup | "all" };

export const MINUTE_MS = 60_000;
export const FRESHNESS_MS = 5 * MINUTE_MS;
export const RETENTION_MS = 7 * 24 * 60 * MINUTE_MS;
export const MINIMUM_LATENCY_SAMPLES = 20;
export const LATENCY_BOUNDS_MS = [25, 50, 100, 200, 350, 500, 750, 1000, 2000, 5000, 10000] as const;

export type TrafficLatency = { limitMs: number; overflow: boolean };

export type TrafficCounts = {
  requests: number;
  requestsPerMinute: number;
  serverErrors: number;
  errorRate: number | null;
  rateLimited: number;
  p95: TrafficLatency | null;
};

export type TrafficSnapshot =
  | { state: "disabled" }
  | {
      state: "available";
      readAt: string;
      lastObservationAt: string | null;
      intervalMinutes: number;
      totals: TrafficCounts | null;
      series: Array<{ start: string; counts: TrafficCounts | null }>;
    };

export function parseTrafficFilters(params: URLSearchParams): TrafficFilters | null {
  const range = params.get("range") ?? "1h";
  const group = params.get("group") ?? "all";

  if (
    params.getAll("range").length > 1 ||
    params.getAll("group").length > 1 ||
    Array.from(params.keys()).some((key) => key !== "range" && key !== "group") ||
    !Object.hasOwn(TRAFFIC_WINDOWS, range) ||
    (group !== "all" && !Object.hasOwn(TRAFFIC_GROUPS, group))
  ) {
    return null;
  }

  return { range: range as TrafficWindow, group: group as TrafficFilters["group"] };
}
