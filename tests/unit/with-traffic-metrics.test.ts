import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { schedule, record, isEnabled } = vi.hoisted(() => ({
  schedule: vi.fn(),
  record: vi.fn(),
  isEnabled: vi.fn(),
}));

vi.mock("next/server", () => ({ after: schedule }));
vi.mock("@/lib/monitoring/traffic-store", () => ({
  recordTrafficResponse: record,
  isTrafficMonitoringEnabled: isEnabled,
}));

import { withTrafficMetrics } from "@/lib/monitoring/with-traffic-metrics";

beforeEach(() => {
  vi.resetAllMocks();
  isEnabled.mockReturnValue(true);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

describe("traffic collector", () => {
  it("returns before storage and records just the group, status, duration and time", async () => {
    const response = new Response("synthetic response", { status: 429 });
    const request = new Request("http://localhost/api/example/synthetic-id?private=fixture", {
      method: "POST",
      body: "synthetic input",
    });
    const original = vi.fn(async (_request: Request) => response);
    const handler = withTrafficMetrics("APPLICATIONS", original);

    expect(await handler(request)).toBe(response);
    expect(original).toHaveBeenCalledWith(request);
    expect(record).not.toHaveBeenCalled();
    await schedule.mock.calls[0][0]();
    expect(record.mock.calls).toEqual([
      ["APPLICATIONS", 429, expect.any(Number), expect.any(Number)],
    ]);
  });

  it("passes through disabled collection and errors thrown by the route", async () => {
    isEnabled.mockReturnValueOnce(false);
    const response = new Response(null, { status: 204 });
    expect(await withTrafficMetrics("DASHBOARD", async () => response)()).toBe(response);

    const error = new Error("synthetic handler failure");
    await expect(withTrafficMetrics("DASHBOARD", async () => { throw error; })()).rejects.toBe(error);
    expect(schedule).not.toHaveBeenCalled();
  });

  it("limits concurrent writes, isolates outages and releases capacity on failure", async () => {
    const failWrites: Array<(error: Error) => void> = [];
    record.mockImplementation(() => new Promise<void>((_, reject) => { failWrites.push(reject); }));
    const response = new Response(null, { status: 200 });
    const handler = withTrafficMetrics("LIFECYCLE", async () => response);
    for (let index = 0; index < 11; index += 1) {
      expect(await handler()).toBe(response);
    }

    const callbacks = schedule.mock.calls.map(([callback]) => callback());
    await callbacks[10];
    expect(record).toHaveBeenCalledTimes(2);

    record.mockResolvedValue(undefined);
    failWrites.forEach((fail) => fail(new Error("database unavailable")));
    await Promise.all(callbacks);
    expect(record).toHaveBeenCalledTimes(10);

    expect(await handler()).toBe(response);
    await schedule.mock.calls[11][0]();
    expect(record).toHaveBeenCalledTimes(11);
  });
});
