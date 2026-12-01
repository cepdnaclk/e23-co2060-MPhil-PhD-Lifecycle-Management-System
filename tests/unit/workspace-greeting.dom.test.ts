/**
 * @vitest-environment jsdom
 */

import { describe, expect, it, vi } from "vitest";

import { getWorkspaceGreeting } from "@/lib/dashboard/workspace-greeting";

describe("workspace greetings", () => {
  it("changes the wording on each page load in the same browser tab", async () => {
    const greetingKey = "pgsms-dashboard-greeting-format";
    window.sessionStorage.removeItem(greetingKey);

    try {
      const formats = [];
      for (let load = 0; load < 5; load += 1) {
        vi.resetModules();
        const { getPageGreetingFormat } = await import("@/lib/dashboard/workspace-greeting");
        const format = getPageGreetingFormat();
        expect(getPageGreetingFormat()).toBe(format);
        formats.push(format);
      }

      expect(formats).toEqual([0, 1, 2, 3, 0]);
      const greetings = formats.slice(0, 4).map((format) =>
        getWorkspaceGreeting("2026-12-01T15:00:00Z", "Sam Perera", format),
      );
      expect(new Set(greetings).size).toBe(4);
      expect(greetings.every((greeting) => greeting.includes("Sam Perera") && greeting.includes("Evening"))).toBe(true);
    } finally {
      window.sessionStorage.removeItem(greetingKey);
    }
  });

  it("uses the date and time in Colombo across midnight", () => {
    expect(getWorkspaceGreeting("2026-12-01T18:29:59Z", "Sam", 2)).toBe("Happy Tuesday Evening, Sam!");
    expect(getWorkspaceGreeting("2026-12-01T18:30:00Z", "Sam", 2)).toBe("Happy Wednesday Morning, Sam!");
  });

  it("puts the welcome and time-of-day greeting on separate lines", () => {
    expect(getWorkspaceGreeting("2026-12-01T15:00:00Z", "Sam\nPerera", 1)).toBe(
      "Welcome back, Sam Perera.\nGood Evening!",
    );
  });
});
