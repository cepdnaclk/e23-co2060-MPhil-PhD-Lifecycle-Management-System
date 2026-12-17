/**
 * @vitest-environment jsdom
 */

import "@testing-library/jest-dom/vitest";

import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("swr", async () => {
  const actual = await vi.importActual<typeof import("swr")>("swr");
  return actual;
});

import { DashboardSummaryClient } from "@/components/dashboard/dashboard-summary-client";
import type { DashboardSummary } from "@/types/dashboard";

const fallbackSummary: DashboardSummary = {
  role: "student",
  roleLabel: "Student",
  title: "Your research journey at a glance",
  subtitle: "Track activity",
  attentionItems: [],
  cards: [
    {
      id: "card-1",
      title: "Open items",
      value: "2",
      description: "Items awaiting action.",
      statusLabel: "Pending",
      statusTone: "warning",
    },
  ],
  quickActions: [
    {
      id: "submit-progress-report",
      label: "Submit Progress Report",
      description: "Open progress reporting.",
      href: "/dashboard/student/progress-reports",
    },
  ],
  lastUpdatedIso: new Date().toISOString(),
};

describe("dashboard summary integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn().mockRejectedValue(new Error("API failure"));
  });

  it("ends the loading state and offers a retry when refresh fails", async () => {
    const user = userEvent.setup();

    render(
      <DashboardSummaryClient role="student" initialSummary={fallbackSummary} />,
    );

    await waitFor(() => {
      expect(
        screen.getByText("We could not refresh the latest dashboard metrics."),
      ).toBeInTheDocument();
    });

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Loading dashboard overview" })).toBeNull();
    let finish!: (response: Response) => void;
    vi.mocked(global.fetch).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(screen.getByRole("status", { name: "Loading dashboard overview" })).toBeInTheDocument();
    finish(Response.json({ summary: fallbackSummary }));
    expect(await screen.findByText("Open items")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
