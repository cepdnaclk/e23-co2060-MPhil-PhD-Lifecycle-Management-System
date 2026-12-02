import { expect, it } from "vitest";

import { buildTrafficExport } from "@/lib/monitoring/traffic-export";

it("exports the selected group and UTC interval values, keeping zeros and missing fields distinct", () => {
  const counts = { requests: 20, requestsPerMinute: 4, serverErrors: 1, errorRate: 0.05, rateLimited: 0, p95: null };
  const { csv, filename } = buildTrafficExport({
    state: "available",
    readAt: "2026-12-02T12:00:00Z",
    lastObservationAt: "2026-12-02T11:54:00Z",
    intervalMinutes: 5,
    totals: counts,
    series: [
      { start: "2026-12-02T11:45:00Z", counts: null },
      { start: "2026-12-02T11:50:00Z", counts },
      { start: "2026-12-02T11:55:00Z", counts: { ...counts, p95: { limitMs: 10_000, overflow: true } } },
    ],
  }, { range: "1h", group: "LIFECYCLE" });

  const [header, missing, observed, overflow] = csv.trimEnd().split("\r\n").map((row) => row.split(","));
  expect(filename).toBe("pgsms-traffic-1h-lifecycle-2026-12-02.csv");
  expect(header).toHaveLength(12);
  expect(missing).toEqual(["2026-12-02T11:45:00Z", "5", "LIFECYCLE", "missing", "", "", "", "", "", "", "", "2026-12-02T12:00:00Z"]);
  expect(observed.slice(3, 11)).toEqual(["recorded", "20", "4", "1", "0.05", "0", "", ""]);
  expect(overflow.slice(9, 11)).toEqual(["10000", "true"]);
});
