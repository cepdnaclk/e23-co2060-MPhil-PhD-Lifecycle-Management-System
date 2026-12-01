/**
 * @vitest-environment jsdom
 */

import "@testing-library/jest-dom/vitest";

import React from "react";
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";

import { DashboardSummaryPanel } from "@/components/dashboard/dashboard-summary-panel";
import type { DashboardSummary } from "@/types/dashboard";

describe("DashboardSummaryPanel", () => {
  it("shows the admin subtitle in the banner and keeps the attention status below it", () => {
    const summary: DashboardSummary = {
      role: "admin",
      roleLabel: "Administrator",
      title: "Admin Overview",
      subtitle: "Prioritize operational issues and keep department workflows moving.",
      attentionItems: [],
      cards: [{
        id: "applications",
        title: "Pending Applications",
        value: "0",
        description: "Applications awaiting review.",
        statusLabel: "Clear",
        statusTone: "success",
      }],
      quickActions: [],
      lastUpdatedIso: "2026-12-01T03:00:00.000Z",
    };

    render(<DashboardSummaryPanel summary={summary} />);

    const banner = screen.getByRole("heading", { level: 1 }).closest("section");
    expect(banner).toContainElement(screen.getByText(summary.subtitle));
    const attention = screen.getByRole("region", { name: "Needs your attention" });
    expect(within(attention).getByText("No urgent work recorded")).toBeInTheDocument();
  });

  it("renders the empty-state UI when there are no KPI cards", () => {
    const emptySummary: DashboardSummary = {
      role: "student",
      roleLabel: "Student",
      title: "Student dashboard",
      subtitle: "No data yet",
      attentionItems: [],
      cards: [],
      quickActions: [],
      lastUpdatedIso: "2026-12-01T11:30:00.000Z",
    };

    render(<DashboardSummaryPanel summary={emptySummary} />);

    expect(screen.getByRole("heading", { name: "Good Evening!", level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId("dashboard-empty-state")).toBeInTheDocument();
    expect(screen.getByText("Nothing to show yet")).toBeInTheDocument();
  });

  it("renders quick actions as links to their configured destination", () => {
    const summary: DashboardSummary = {
      role: "supervisor",
      roleLabel: "Supervisor",
      title: "Supervision overview",
      subtitle: "Track pending work",
      attentionItems: [
        {
          id: "unsigned-reports",
          title: "Reports need review",
          description: "Review submitted reports.",
          value: "1",
          href: "/dashboard/supervisor/progress-reports/sign",
          tone: "warning",
        },
      ],
      cards: [
        {
          id: "unsigned-reports",
          title: "Submitted Reports",
          value: "1",
          description: "Reports ready for supervisor monitoring.",
          statusLabel: "Ready to monitor",
          statusTone: "warning",
        },
      ],
      quickActions: [
        {
          id: "monitor-progress-reports",
          label: "Monitor Progress Reports",
          description: "View submitted progress reports for assigned students.",
          href: "/dashboard/supervisor/progress-reports/sign",
        },
      ],
      lastUpdatedIso: "2026-12-01T06:29:00.000Z",
    };

    const { rerender } = render(<DashboardSummaryPanel summary={summary} displayName="  Sam Perera  " />);

    expect(screen.getByText("Supervisor Workspace")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Good Morning, Sam Perera!", level: 1 })).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Monitor Progress Reports/ }),
    ).toHaveAttribute("href", "/dashboard/supervisor/progress-reports/sign");
    expect(screen.getByText("Needs your attention")).toBeInTheDocument();
    expect(screen.getAllByText("Reports need review")).toHaveLength(2);

    rerender(
      <DashboardSummaryPanel
        summary={{ ...summary, lastUpdatedIso: "2026-12-01T06:30:00.000Z" }}
        displayName="Sam Perera"
      />,
    );

    expect(screen.getByRole("heading", { name: "Good Afternoon, Sam Perera!", level: 1 })).toBeInTheDocument();
  });
});
