import { aggregateTraffic, emptyTrafficCounts } from "./traffic-aggregation";
import { MINUTE_MS, type TrafficFilters, type TrafficGroup } from "./traffic-contract";

const END = Date.UTC(2026, 0, 15, 12);
const GROUP_VOLUME = {
  APPLICATIONS: 45,
  AUTHENTICATION: 67,
  DASHBOARD: 81,
  LIFECYCLE: 32,
} satisfies Record<TrafficGroup, number>;

const GROUPS = Object.keys(GROUP_VOLUME) as TrafficGroup[];

// Fixed fictional observations so filters describe the same scenario.
const minutes = Array.from({ length: 288 }, (_, index) => {
  const minutesAgo = (288 - index) * 5;
  const spike = minutesAgo >= 15 && minutesAgo <= 30;
  const seasonal = 0.7 + 0.35 * Math.sin((index / 288) * Math.PI * 2 - 1);
  return GROUPS.map((group, groupIndex) => {
    const counts = emptyTrafficCounts();
    const ripple = ((index * 7 + groupIndex * 3) % 13) / 15;
    counts.requests = Math.round(GROUP_VOLUME[group] * (seasonal + ripple + (spike ? 1.1 : 0)));
    counts.serverErrors = spike
      ? Math.round(counts.requests * 0.047)
      : Number((index + groupIndex) % 6 === 0);
    counts.rateLimited = spike ? Math.round(counts.requests * 0.022) : Number(index % 23 === 0);

    const slow = Math.round(counts.requests * 0.12);
    counts.latencyCounts[2 + (groupIndex % 3)] = counts.requests - slow;
    counts.latencyCounts[spike ? 6 + (index % 3) : 3 + ((index + groupIndex) % 4)] += slow;

    return { ...counts, bucketStart: new Date(END - minutesAgo * MINUTE_MS), group };
  });
}).flat();

export function getTrafficSample(filters: TrafficFilters) {
  return aggregateTraffic(minutes, filters, END);
}
