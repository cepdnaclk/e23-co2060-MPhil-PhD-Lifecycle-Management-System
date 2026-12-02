import { describe, expect, it } from "vitest";

import { aggregateTraffic, emptyTrafficCounts } from "@/lib/monitoring/traffic-aggregation";
import { parseTrafficFilters, type TrafficGroup } from "@/lib/monitoring/traffic-contract";

const now = Date.parse("2026-12-02T12:00:59Z");

function minute(
  time: string,
  group: TrafficGroup,
  requests: number,
  latencyBin: number,
  serverErrors = 0,
  rateLimited = 0,
) {
  const latencyCounts = emptyTrafficCounts().latencyCounts;
  latencyCounts[latencyBin] = requests;
  return {
    bucketStart: new Date(`2026-12-02T${time}:00Z`),
    group,
    requests,
    serverErrors,
    rateLimited,
    latencyCounts,
  };
}

describe("traffic aggregation", () => {
  it("uses half-open UTC windows, a matching denominator and merged histograms", () => {
    const rows = [
      minute("10:59", "APPLICATIONS", 50, 0),
      minute("11:00", "APPLICATIONS", 80, 1, 8, 2),
      minute("11:05", "APPLICATIONS", 20, 7, 2),
      minute("11:06", "LIFECYCLE", 100, 0, 70),
      minute("12:00", "APPLICATIONS", 10, 11),
    ];

    const result = aggregateTraffic(rows, { range: "1h", group: "APPLICATIONS" }, now);
    expect(result.totals).toEqual({
      requests: 100,
      requestsPerMinute: 100 / 60,
      serverErrors: 10,
      errorRate: 0.1,
      rateLimited: 2,
      p95: { limitMs: 1000, overflow: false },
    });
    expect(result.series).toHaveLength(12);
    expect(result.series[0]).toMatchObject({ start: "2026-12-02T11:00:00.000Z", counts: { requests: 80 } });
    expect(result.series[1]).toMatchObject({ start: "2026-12-02T11:05:00.000Z", counts: { requests: 20 } });
    expect(result.series[2].counts).toBeNull();

    const all = aggregateTraffic(rows, { range: "1h", group: "all" }, now);
    expect(all.totals).toMatchObject({ requests: 200, serverErrors: 80, errorRate: 0.4 });
  });

  it("distinguishes a scoped zero from an unobserved interval and window", () => {
    const filters = { range: "1h", group: "AUTHENTICATION" } as const;
    const empty = aggregateTraffic([], filters, now);
    expect(empty.totals).toBeNull();
    expect(empty.series.every(({ counts }) => counts === null)).toBe(true);

    const scoped = aggregateTraffic([minute("11:03", "APPLICATIONS", 25, 11)], filters, now);
    expect(scoped.totals).toMatchObject({ requests: 0, errorRate: null, p95: null });
    expect(scoped.series[0].counts?.requestsPerMinute).toBe(0);
    expect(scoped.series[1].counts).toBeNull();
  });

  it("suppresses sparse samples and reports the open-ended latency bucket", () => {
    const filters = { range: "1h", group: "all" } as const;
    const sparse = aggregateTraffic([minute("11:37", "DASHBOARD", 19, 11)], filters, now);
    expect(sparse.totals?.p95).toBeNull();

    const overflow = aggregateTraffic([minute("11:37", "DASHBOARD", 20, 11)], filters, now);
    expect(overflow.totals?.p95).toEqual({ limitMs: 10_000, overflow: true });
  });

  it.each([
    "range=100d", "range=__proto__", "group=STUDENT", "group=", "until=2026-12-02",
    "range=1h&range=24h", "group=all&group=LIFECYCLE",
  ])("rejects invalid filter query %s", (query) => {
    expect(parseTrafficFilters(new URLSearchParams(query))).toBeNull();
  });

  it("accepts only bounded ranges and allowlisted groups", () => {
    expect(parseTrafficFilters(new URLSearchParams())).toEqual({ range: "1h", group: "all" });
    expect(parseTrafficFilters(new URLSearchParams("range=24h&group=LIFECYCLE")))
      .toEqual({ range: "24h", group: "LIFECYCLE" });
  });
});
