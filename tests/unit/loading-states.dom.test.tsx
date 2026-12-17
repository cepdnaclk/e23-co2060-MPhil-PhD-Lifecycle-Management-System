/**
 * @vitest-environment jsdom
 */

import "@testing-library/jest-dom/vitest";

import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";

vi.mock("next/navigation", () => ({ usePathname: vi.fn() }));

import { DashboardPageLoading } from "@/components/dashboard/dashboard-page-loading";
import { LoadingScreen } from "@/components/ui/loading-screen";
import AppLoading from "@/app/loading";
import DashboardLoading from "@/app/dashboard/loading";
import AdminDashboardLoading from "@/app/dashboard/admin/loading";
import ExaminerDashboardLoading from "@/app/dashboard/examiner/loading";
import HodDashboardLoading from "@/app/dashboard/hod/loading";
import StudentDashboardLoading from "@/app/dashboard/student/loading";
import SupervisorDashboardLoading from "@/app/dashboard/supervisor/loading";

const dashboardLoadingBoundaries = [
  ["admin", AdminDashboardLoading],
  ["examiner", ExaminerDashboardLoading],
  ["hod", HodDashboardLoading],
  ["student", StudentDashboardLoading],
  ["supervisor", SupervisorDashboardLoading],
] as const;

function expectSkeleton(name: string) {
  const status = screen.getByRole("status", { name });
  expect(status).toHaveAttribute("aria-busy", "true");
  const placeholders = status.querySelectorAll('[data-slot="skeleton"]');
  expect(placeholders.length).toBeGreaterThan(1);
  for (const placeholder of placeholders) {
    expect(placeholder).toHaveAttribute("aria-hidden", "true");
    expect(placeholder).toHaveClass("motion-safe:animate-pulse");
  }
  expect(document.querySelector('[data-loader-ring], [class*="animate-spin"], button, a')).toBeNull();
}

describe("Loading states", () => {
  it("keeps the app spinner for sign-in navigation", () => {
    vi.mocked(usePathname).mockReturnValue("/login");
    render(<AppLoading />);
    expect(document.querySelectorAll("[data-loader-ring]")).toHaveLength(2);
    expect(document.querySelector('[data-slot="skeleton"]')).toBeNull();
  });

  it.each(["/dashboard/calendar", "/dashboard/admin", "/dashboard/student/documents"])(
    "avoids the app spinner before the nested boundary streams for %s",
    (pathname) => {
      vi.mocked(usePathname).mockReturnValue(pathname);
      render(<AppLoading />);
      expect(document.querySelector("[data-dashboard-page-loading]")).toBeInTheDocument();
      expect(document.querySelector('[data-slot="skeleton"]')).toBeInTheDocument();
      expect(document.querySelector("[data-loader-ring]")).toBeNull();
    },
  );

  it("announces a branded full-screen loading message", () => {
    render(<LoadingScreen message="Signing you out…" />);

    expect(screen.getByRole("status", { name: "Signing you out…" })).toBeInTheDocument();
    expect(screen.getByText("Signing you out…")).toBeInTheDocument();
    expect(document.querySelectorAll("[data-loader-ring]")).toHaveLength(2);
    expect(document.querySelector("img")).not.toBeInTheDocument();
  });

  it.each(dashboardLoadingBoundaries)(
    "loads the %s overview with a banner and work panels",
    (role, LoadingBoundary) => {
      vi.mocked(usePathname).mockReturnValue(`/dashboard/${role}`);
      render(<LoadingBoundary />);
      expectSkeleton("Loading dashboard overview");
      expect(document.querySelector("[data-dashboard-page-loading] .bg-primary")).toBeInTheDocument();
    },
  );

  it.each(["admin/users", "examiner/vivas", "hod/progress", "student/proposals", "supervisor/students"])(
    "uses a content skeleton for %s inside the role layout",
    (path) => {
      vi.mocked(usePathname).mockReturnValue(`/dashboard/${path}`);
      render(<DashboardPageLoading />);
      expectSkeleton("Loading dashboard content");
      expect(document.querySelector(".bg-primary")).toBeNull();
    },
  );

  it.each(["calendar", "messages", "account/profile", "help"])(
    "covers the shared %s route before its layout loads",
    (path) => {
      vi.mocked(usePathname).mockReturnValue(`/dashboard/${path}`);
      render(<DashboardLoading />);
      expectSkeleton(path === "calendar" ? "Loading calendar" : "Loading dashboard content");
    },
  );
});
