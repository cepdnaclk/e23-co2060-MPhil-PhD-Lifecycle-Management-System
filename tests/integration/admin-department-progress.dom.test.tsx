/**
 * @vitest-environment jsdom
 */

import "@testing-library/jest-dom/vitest";

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

import AdminProgressPage from "@/app/dashboard/admin/progress/page";
import { prisma } from "@/lib/prisma/client";

vi.mock("@/lib/dashboard/server", () => ({
  getServerDashboardContext: vi.fn().mockResolvedValue({
    auth: { role: "ADMINISTRATOR" },
  }),
}));

vi.mock("@/lib/prisma/client", () => ({
  prisma: {
    $transaction: vi.fn((queries: Array<Promise<unknown>>) => Promise.all(queries)),
    student: {
      findMany: vi.fn().mockResolvedValue([]),
      groupBy: vi.fn().mockResolvedValue([]),
    },
  },
}));

it("shows one progress table at a time with the selected cohort's milestones and export", async () => {
  const user = userEvent.setup();
  render(await AdminProgressPage({ searchParams: Promise.resolve({}) }));

  const tabList = screen.getByRole("tablist", { name: "Programme and study mode" });
  expect(within(tabList).getAllByRole("tab")).toHaveLength(4);
  expect(within(tabList).getByRole("tab", { name: "MPhil Part-time" })).toBeVisible();
  const defaultTab = within(tabList).getByRole("tab", { name: "MPhil Full-time" });
  expect(defaultTab).toHaveAttribute("aria-selected", "true");
  const defaultPanel = screen.getByRole("tabpanel", { name: "MPhil Full-time" });
  expect(within(defaultPanel).getByRole("columnheader", { name: "M4" })).toBeVisible();
  expect(within(defaultPanel).queryByRole("columnheader", { name: "M5" })).toBeNull();

  const partTimeTab = within(tabList).getByRole("tab", { name: "PhD Part-time" });
  await user.click(partTimeTab);
  expect(partTimeTab).toHaveAttribute("aria-selected", "true");
  expect(defaultPanel).not.toBeVisible();
  const partTimePanel = screen.getByRole("tabpanel", { name: "PhD Part-time" });
  expect(within(partTimePanel).getByRole("columnheader", { name: "M9" })).toBeVisible();
  expect(within(partTimePanel).getByRole("link", { name: "Export all filtered rows" }))
    .toHaveAttribute("href", "/api/progress-tables?programType=PHD&studyMode=PART_TIME&format=csv");

  await user.keyboard("{ArrowLeft}");
  const fullTimeTab = within(tabList).getByRole("tab", { name: "PhD Full-time" });
  expect(fullTimeTab).toHaveFocus();
  expect(fullTimeTab).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("tabpanel", { name: "PhD Full-time" })).toBeVisible();
  expect(screen.getAllByRole("table")).toHaveLength(1);
});

it("combines student group filters and includes them in the selected cohort's export", async () => {
  const query = "A&B Student";
  vi.mocked(prisma.$transaction).mockClear();
  vi.mocked(prisma.student.findMany).mockClear();
  vi.mocked(prisma.student.findMany).mockResolvedValueOnce([
    {
      id: "student-1",
      academicStatus: "UNDER_REVIEW",
      enrollmentDate: new Date("2026-01-31T00:00:00Z"),
      expectedCompletionDate: null,
      user: { displayName: query },
      milestones: [],
      supervisorAssignments: [],
      theses: [],
      programmeCompletion: null,
      graduationRecord: null,
    },
  ] as never);
  vi.mocked(prisma.student.groupBy).mockResolvedValueOnce([
    { programType: "MPHIL", studyMode: "FULL_TIME", _count: { _all: 1 } },
  ] as never);

  const user = userEvent.setup();
  render(await AdminProgressPage({
    searchParams: Promise.resolve({
      query: ` ${query} `,
      enrollmentYear: "2026",
      academicStatus: "UNDER_REVIEW",
      lifecycleStage: "ADMITTED",
      overdue: "OVERDUE",
    }),
  }));

  const search = screen.getByRole("search", { name: "Department progress" });
  expect(within(search).getByRole("searchbox", { name: "Student name or ID" })).toHaveValue(query);
  expect(within(search).getByRole("textbox", { name: "Enrolment year" })).toHaveValue("2026");
  expect(within(search).getByRole("combobox", { name: "Academic status" })).toHaveValue("UNDER_REVIEW");
  expect(within(search).getByRole("combobox", { name: "Lifecycle stage" })).toHaveValue("ADMITTED");
  expect(within(search).getByRole("combobox", { name: "Milestone progress" })).toHaveValue("OVERDUE");
  expect(within(search).getByRole("link", { name: "Clear filters" }))
    .toHaveAttribute("href", "/dashboard/admin/progress");

  const where = {
    academicStatus: "UNDER_REVIEW",
    enrollmentDate: { gte: new Date("2026-01-01T00:00:00Z"), lt: new Date("2027-01-01T00:00:00Z") },
    AND: [{ AND: expect.arrayContaining([{ milestones: { none: { status: { in: ["APPROVED", "WAIVED"] } } } }]) }],
    milestones: { some: { dueDate: { lt: expect.any(Date) }, status: { notIn: ["APPROVED", "WAIVED"] } } },
    OR: [
      { id: { contains: query, mode: "insensitive" } },
      { user: { displayName: { contains: query, mode: "insensitive" } } },
    ],
  };
  expect(prisma.$transaction).toHaveBeenCalledExactlyOnceWith(
    [expect.any(Promise), expect.any(Promise), expect.any(Promise), expect.any(Promise), expect.any(Promise)],
  );
  expect(prisma.student.findMany).toHaveBeenCalledTimes(4);
  for (const [options] of vi.mocked(prisma.student.findMany).mock.calls) {
    expect(options?.where).toMatchObject(where);
  }
  expect(prisma.student.groupBy).toHaveBeenLastCalledWith(
    expect.objectContaining({ where: { OR: Array(4).fill(expect.objectContaining(where)) } }),
  );
  expect(screen.getByText(query)).toBeVisible();
  expect(screen.getByRole("cell", { name: "Under review" })).toBeVisible();
  expect(screen.getByText("Showing 1 of 1 matching students")).toBeVisible();

  await user.click(screen.getByRole("tab", { name: "PhD Part-time" }));
  const panel = screen.getByRole("tabpanel", { name: "PhD Part-time" });
  expect(within(panel).getByText("No students match these filters in this cohort.")).toBeVisible();
  const exportHref = within(panel).getByRole("link", { name: "Export all filtered rows" })
    .getAttribute("href");
  expect(exportHref).toBe("/api/progress-tables?programType=PHD&studyMode=PART_TIME&format=csv&query=A%26B+Student&enrollmentYear=2026&academicStatus=UNDER_REVIEW&lifecycleStage=ADMITTED&overdue=OVERDUE");
});
