/**
 * @vitest-environment jsdom
 */

import "@testing-library/jest-dom/vitest";

import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BackToTop } from "@/components/layout/back-to-top";

vi.mock("@/hooks/use-page-scroll-region", () => ({
  usePageScrollRegion: () => "middle",
}));

describe("BackToTop", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("smoothly returns to the homepage top without navigating to another page", async () => {
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    window.history.replaceState(null, "", "/?source=footer#research");
    render(<BackToTop />);

    await userEvent.click(screen.getByRole("link", { name: "Back to top" }));

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
    expect(window.location.pathname).toBe("/");
    expect(window.location.search).toBe("?source=footer");
    expect(window.location.hash).toBe("");
  });
});
