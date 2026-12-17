/** @vitest-environment jsdom */

import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";

import { TrafficMonitoringPanel } from "@/components/admin/traffic-monitoring-panel";
import type { TrafficSnapshot } from "@/lib/monitoring/traffic-contract";

const liveEmpty: TrafficSnapshot = {
  state: "available",
  readAt: "2026-01-15T12:00:00Z",
  lastObservationAt: null,
  intervalMinutes: 5,
  totals: null,
  series: [{ start: "2026-01-15T11:55:00Z", counts: null }],
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows interactive, clearly labeled sample charts when collection is disabled", async () => {
  const fetchTraffic = vi.fn().mockResolvedValueOnce(Response.json({ state: "disabled" }))
    .mockImplementation(async () => Response.json(liveEmpty));
  vi.stubGlobal("fetch", fetchTraffic);
  const user = userEvent.setup();
  render(<TrafficMonitoringPanel />);

  expect(screen.getByRole("status", { name: "Loading traffic data" })).toHaveAttribute("aria-busy", "true");
  expect(document.querySelector('[class*="animate-spin"]')).toBeNull();
  expect(await screen.findByText("Sample data", { exact: true })).toBeVisible();
  expect(screen.queryByRole("status", { name: "Loading traffic data" })).toBeNull();
  expect(screen.getByText(/The charts show fictional traffic/)).toBeVisible();
  expect(screen.queryByText("Last successful read")).toBeNull();
  expect(screen.getByRole("group", { name: "Requests by interval" })).toBeVisible();

  await user.selectOptions(screen.getByLabelText("Route group"), "APPLICATIONS");
  await user.selectOptions(screen.getByLabelText("Time range"), "6h");
  expect(fetchTraffic).toHaveBeenCalledTimes(1);
  expect(within(screen.getByRole("group", { name: "Requests by interval" })).getAllByRole("button")).toHaveLength(24);

  await user.click(screen.getByRole("button", { name: "Chart p95 duration" }));
  const duration = within(screen.getByRole("group", { name: "p95 duration by interval" }));
  const bars = duration.getAllByRole("button");
  await user.click(bars[0]);
  await user.keyboard("{ArrowRight}");
  expect(bars[1]).toHaveFocus();
  expect(bars[1]).toHaveAttribute("aria-pressed", "true");
  await user.click(screen.getByText("View interval data"));
  expect(screen.getByText(/Fictional sample responses by interval/)).toBeVisible();

  await user.click(screen.getByRole("button", { name: "Check collector" }));
  expect(await screen.findByText("No traffic observations in this time range")).toBeVisible();
  expect(fetchTraffic.mock.calls.at(-1)?.[0]).toContain("range=6h&group=APPLICATIONS");
  expect(screen.queryByText("Sample data", { exact: true })).toBeNull();
});

it("shows skeletons during a manual refresh of existing traffic data", async () => {
  let finish!: (response: Response) => void;
  const refresh = new Promise<Response>((resolve) => { finish = resolve; });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json(liveEmpty)).mockReturnValueOnce(refresh));
  const user = userEvent.setup();
  render(<TrafficMonitoringPanel />);
  await screen.findByText("Last successful read");
  await user.click(screen.getByRole("button", { name: "Refresh" }));
  expect(screen.getByRole("status", { name: "Loading traffic data" })).toBeVisible();
  expect(document.querySelector('[class*="animate-spin"]')).toBeNull();
  finish(Response.json(liveEmpty));
  expect(await screen.findByText("Last successful read")).toBeVisible();
  expect(screen.queryByRole("status", { name: "Loading traffic data" })).toBeNull();
});

it("keeps live gaps visible and lets administrators preview without mixing data", async () => {
  const fetchTraffic = vi.fn().mockImplementation(async () => Response.json(liveEmpty));
  vi.stubGlobal("fetch", fetchTraffic);
  const user = userEvent.setup();
  render(<TrafficMonitoringPanel />);

  expect(await screen.findByText("No traffic observations in this time range")).toBeVisible();
  expect(screen.getByText("This interval has no recorded responses.")).toBeVisible();
  expect(screen.getByText("Last successful read")).toBeVisible();

  await user.click(screen.getByRole("button", { name: "View sample data" }));
  expect(screen.getByText("Sample data", { exact: true })).toBeVisible();
  expect(screen.queryByText("Last successful read")).toBeNull();

  await user.click(screen.getByRole("button", { name: "Back to live" }));
  expect(await screen.findByText("No traffic observations in this time range")).toBeVisible();
  expect(screen.queryByText("Sample data", { exact: true })).toBeNull();
});

it("runs operations checks on demand and links recoverable notifications even without traffic collection", async () => {
  const fetchTraffic = vi.fn(async (url: string) => Response.json(
    url.endsWith("/operations") ? {
      checkedAt: "2026-01-15T12:00:00Z",
      databaseQueryMs: 3,
      collector: "disabled",
      maintenance: null,
      notificationRecovery: { failed: 2, deadLetter: 1 },
    } : { state: "disabled" },
  ));
  vi.stubGlobal("fetch", fetchTraffic);
  const user = userEvent.setup();
  render(<TrafficMonitoringPanel />);
  await screen.findByText("Sample data", { exact: true });

  await user.click(screen.getByText("Operations tools", { exact: true }));
  expect(screen.getByRole("button", { name: "Export live CSV" })).toBeDisabled();
  expect(fetchTraffic).toHaveBeenCalledTimes(1);
  await user.click(screen.getByRole("button", { name: "Run system check" }));
  expect(await screen.findByText("Responded · 3 ms")).toBeVisible();
  expect(screen.getByText("No runs recorded")).toBeVisible();
  expect(screen.getByRole("link", { name: "2 failed" })).toHaveAttribute("href", "/dashboard/admin/outbox?status=FAILED");
  expect(screen.getByRole("link", { name: "1 dead-letter" })).toHaveAttribute("href", "/dashboard/admin/outbox?status=DEAD_LETTER");
});
