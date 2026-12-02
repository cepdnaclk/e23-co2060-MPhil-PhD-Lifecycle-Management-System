import {
  LATENCY_BOUNDS_MS,
  MINIMUM_LATENCY_SAMPLES,
  MINUTE_MS,
  TRAFFIC_WINDOWS,
  type TrafficCounts,
  type TrafficFilters,
  type TrafficGroup,
  type TrafficLatency,
} from "./traffic-contract";

type StoredCounts = {
  requests: number;
  serverErrors: number;
  rateLimited: number;
  latencyCounts: number[];
};

type TrafficMinute = StoredCounts & {
  bucketStart: Date;
  group: TrafficGroup;
};

export function emptyTrafficCounts(): StoredCounts {
  return {
    requests: 0,
    serverErrors: 0,
    rateLimited: 0,
    latencyCounts: Array<number>(LATENCY_BOUNDS_MS.length + 1).fill(0),
  };
}

export function trafficMinuteStart(timeMs: number) {
  return Math.floor(timeMs / MINUTE_MS) * MINUTE_MS;
}

export function trafficWindowBounds(filters: TrafficFilters, nowMs: number) {
  const { minutes, interval } = TRAFFIC_WINDOWS[filters.range];
  const end = trafficMinuteStart(nowMs);
  return { start: end - minutes * MINUTE_MS, end, minutes, interval };
}

function addCounts(target: StoredCounts, source: StoredCounts) {
  target.requests += source.requests;
  target.serverErrors += source.serverErrors;
  target.rateLimited += source.rateLimited;
  for (const [index, count] of source.latencyCounts.entries()) {
    target.latencyCounts[index] += count;
  }
}

function p95FromHistogram(bins: number[]): TrafficLatency | null {
  const sampleSize = bins.reduce((sum, count) => sum + count, 0);
  if (sampleSize < MINIMUM_LATENCY_SAMPLES) return null;

  const rank = Math.ceil(sampleSize * 0.95);
  let cumulative = 0;

  for (const [index, count] of bins.entries()) {
    cumulative += count;
    if (cumulative >= rank) {
      const bound = LATENCY_BOUNDS_MS[index];
      return {
        limitMs: bound ?? LATENCY_BOUNDS_MS[LATENCY_BOUNDS_MS.length - 1],
        overflow: bound === undefined,
      };
    }
  }

  return null;
}

function summarize(counts: StoredCounts, minutes: number): TrafficCounts {
  return {
    requests: counts.requests,
    requestsPerMinute: counts.requests / minutes,
    serverErrors: counts.serverErrors,
    errorRate: counts.requests > 0 ? counts.serverErrors / counts.requests : null,
    rateLimited: counts.rateLimited,
    p95: p95FromHistogram(counts.latencyCounts),
  };
}

export function aggregateTraffic(
  rows: TrafficMinute[],
  filters: TrafficFilters,
  nowMs: number,
) {
  const { start, end, minutes, interval } = trafficWindowBounds(filters, nowMs);
  const intervalMs = interval * MINUTE_MS;
  const bins = Array.from({ length: minutes / interval }, () => ({
    observed: false,
    counts: emptyTrafficCounts(),
  }));
  const totals = emptyTrafficCounts();
  let observed = false;

  for (const row of rows) {
    const time = row.bucketStart.getTime();
    if (time < start || time >= end) continue;

    const bin = bins[Math.floor((time - start) / intervalMs)];
    observed = true;
    bin.observed = true;

    if (filters.group === "all" || filters.group === row.group) {
      addCounts(bin.counts, row);
      addCounts(totals, row);
    }
  }

  return {
    intervalMinutes: interval,
    totals: observed ? summarize(totals, minutes) : null,
    series: bins.map((bin, index) => ({
      start: new Date(start + index * intervalMs).toISOString(),
      counts: bin.observed ? summarize(bin.counts, interval) : null,
    })),
  };
}
