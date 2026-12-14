// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { render } from "@testing-library/react";
import { dashboardArtwork } from "@/components/dashboard/dashboard-artwork";
import { DashboardEmptyState } from "@/components/dashboard/dashboard-empty-state";

for (const [key, panel, opacity] of [
  ["applications", "application-list", [0.82, 0.87]],
  ["manageUsers", "user-management", [0.85, 0.86]],
  ["scheduleVivas", "viva-schedule", [0.94, 0.91]],
] as const) {
  it("keeps subordinate two-theme artwork in " + key, () => {
    const source = readFileSync("src/components/admin/" + panel + "-panel.tsx", "utf8");
    const usage = source.match(/<DashboardEmptyState\b[^>]*>/g)?.find(tag => tag.includes('artwork="' + key + '"'));
    expect(usage).toMatch(/\scompact(?:\s|\/)/);
    const { container, getByText } = render(<DashboardEmptyState compact title="Empty" artwork={key} />);
    const frame = container.querySelector<HTMLElement>('[aria-hidden="true"]')!;
    expect(frame.style.getPropertyValue("--artwork-mobile-width")).toBe("128px");
    expect(frame.style.getPropertyValue("--artwork-desktop-width")).toBe("144px");
    expect(Array.from(frame.children, el => Number(getComputedStyle(el).opacity))).toEqual(opacity);
    expect(frame.querySelectorAll('img[alt=""]')).toHaveLength(2);
    expect(frame.contains(getByText("Empty"))).toBe(false);
  });
}

it("provides both theme assets for each declared crop", () => {
  for (const { path } of Object.values(dashboardArtwork)) {
    for (const theme of ["light", "dark"]) {
      const image = readFileSync("public/Dashboards/" + path + "-" + theme + "-transparent.png");
      expect(image.toString("hex", 0, 8)).toBe("89504e470d0a1a0a");
    }
  }
});
