// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://pgsms.example.test/"}

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { ACCOUNT_APPEARANCE_KEY, ACCOUNT_HINT_KEY, ACCOUNT_PREFERENCES_EVENT } from "@/lib/account/appearance";
import { clearBrowserAccountAppearance, currentAccountAppearance } from "@/lib/account/client";
import { secureFetch } from "@/lib/security/client-request";
import { syncThemePreference } from "@/lib/theme";

vi.mock("@/lib/security/client-request", () => ({ secureFetch: vi.fn() }));

const marker = "b68fead0-68b9-45d2-93b4-30d3a2374ecf";
const otherMarker = "8ba258e6-c6e9-4cd3-9df2-1b0a70645216";
let stopSync: () => void;

function showServerAppearance(owner: string, theme = "DARK") {
  document.cookie = `${ACCOUNT_HINT_KEY}=${owner}; Path=/; Secure`;
  document.cookie = `${ACCOUNT_APPEARANCE_KEY}=${owner}.${theme}.-.-; Path=/; Secure`;
  window.dispatchEvent(new Event(ACCOUNT_PREFERENCES_EVENT));
}

describe("account theme when saving is unavailable", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({
      matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    })));
    stopSync = syncThemePreference();
    showServerAppearance(marker);
  });

  afterEach(() => {
    cleanup();
    stopSync();
    clearBrowserAccountAppearance();
    vi.resetAllMocks();
    vi.unstubAllGlobals();
  });

  it("keeps Light through resync for this sign-in and ignores it after an account switch", async () => {
    vi.mocked(secureFetch).mockResolvedValueOnce(Response.json({ error: "Database update pending." }, { status: 503 }));
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole("button", { name: "Dark mode" }));
    await screen.findByText("Theme changed in this browser. Account sync is unavailable.");

    await act(async () => { showServerAppearance(marker); });
    expect(currentAccountAppearance()?.theme).toBe("LIGHT");
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    await act(async () => { showServerAppearance(otherMarker); });
    expect(currentAccountAppearance()?.theme).toBe("DARK");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("returns to the saved account theme when the server write succeeds again", async () => {
    vi.mocked(secureFetch).mockResolvedValueOnce(Response.json({}, { status: 503 })).mockImplementationOnce(async () => {
      showServerAppearance(marker);
      return Response.json({ theme: "DARK", motion: null, sidebarExpanded: null, landingPage: null });
    });
    render(<ThemeToggle />);
    const button = screen.getByRole("button", { name: "Dark mode" });
    fireEvent.click(button);
    await screen.findByText("Theme changed in this browser. Account sync is unavailable.");
    await act(async () => { fireEvent.click(button); });
    await waitFor(() => expect(currentAccountAppearance()?.theme).toBe("DARK"));
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });
});
