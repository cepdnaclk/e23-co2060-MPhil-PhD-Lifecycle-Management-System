import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase-admin/app", () => ({
  cert: vi.fn(() => "mock-cert"),
  getApps: vi.fn(() => [{ name: "pglms-firebase-admin" }]),
  initializeApp: vi.fn(),
}));

vi.mock("firebase-admin/auth", () => ({
  getAuth: vi.fn(),
}));

import {
  buildSessionCookieOptions,
  generateFirebasePasswordSetupLink,
  verifyFirebaseToken,
} from "@/lib/firebase/admin";
import {
  SESSION_ACTIVITY_COOKIE_NAME,
  SESSION_INACTIVITY_TIMEOUT_MS,
  buildSessionActivityValue,
  hasSessionExpiredByInactivity,
} from "@/lib/security/session";
import { getAuth } from "firebase-admin/auth";

describe("password email action links", () => {
  const settings = { url: "https://pgsms.example/login" };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ["setup", "/set-password"],
    ["reset", "/reset-password"],
  ] as const)("routes %s links to the application while preserving the Firebase code", async (purpose, pathname) => {
    const generate = vi.fn().mockResolvedValue(
      "https://project.firebaseapp.com/__/auth/action?apiKey=provider-key&mode=resetPassword&oobCode=one%2Btime%2Fcode&continueUrl=https%3A%2F%2Felsewhere.example",
    );
    vi.mocked(getAuth).mockReturnValue({ generatePasswordResetLink: generate } as never);

    const link = new URL(await generateFirebasePasswordSetupLink("student@example.com", settings, purpose));

    expect(generate).toHaveBeenCalledWith("student@example.com", {
      url: `https://pgsms.example/${purpose === "setup" ? "account-ready" : "password-reset-success"}`,
    });
    expect(link.origin).toBe("https://pgsms.example");
    expect(link.pathname).toBe(pathname);
    expect(link.searchParams.get("mode")).toBe("resetPassword");
    expect(link.searchParams.get("oobCode")).toBe("one+time/code");
    expect(link.searchParams.has("continueUrl")).toBe(false);
  });

  it("uses the setup page for existing account-provisioning callers", async () => {
    vi.mocked(getAuth).mockReturnValue({
      generatePasswordResetLink: vi.fn().mockResolvedValue("https://project.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=code"),
    } as never);
    expect(await generateFirebasePasswordSetupLink("new@example.com", settings)).toBe(
      "https://pgsms.example/set-password?mode=resetPassword&oobCode=code",
    );
  });

  it("rejects malformed provider links and untrusted application URLs", async () => {
    const generate = vi.fn().mockResolvedValue("https://project.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=code");
    vi.mocked(getAuth).mockReturnValue({ generatePasswordResetLink: generate } as never);
    await expect(generateFirebasePasswordSetupLink("student@example.com", settings)).rejects.toThrow("Unable to generate");
    generate.mockClear();
    await expect(generateFirebasePasswordSetupLink("student@example.com", { url: "http://remote.example/login" })).rejects.toThrow("trusted application URL");
    expect(generate).not.toHaveBeenCalled();
  });
});

describe("verifyFirebaseToken", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("extracts the intended role from a verified JWT", async () => {
    vi.mocked(getAuth).mockReturnValue({
      verifyIdToken: vi.fn().mockResolvedValue({
        uid: "firebase-123",
        email: "student@example.com",
        role: "STUDENT",
      }),
    } as never);

    const decodedToken = await verifyFirebaseToken("mock.jwt.token");

    expect(decodedToken.uid).toBe("firebase-123");
    expect(decodedToken.role).toBe("STUDENT");
  });
});

describe("buildSessionCookieOptions", () => {
  it("returns httpOnly, secure, sameSite=lax cookie settings", () => {
    expect(buildSessionCookieOptions()).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
    });
  });
});

describe("session inactivity helpers", () => {
  it("treats missing or stale activity cookies as expired after 30 minutes", () => {
    const now = new Date("2026-05-01T10:00:00.000Z").getTime();

    expect(hasSessionExpiredByInactivity(null, now)).toBe(true);
    expect(
      hasSessionExpiredByInactivity(
        buildSessionActivityValue(now - SESSION_INACTIVITY_TIMEOUT_MS + 1),
        now,
      ),
    ).toBe(false);
    expect(
      hasSessionExpiredByInactivity(
        buildSessionActivityValue(now - SESSION_INACTIVITY_TIMEOUT_MS - 1),
        now,
      ),
    ).toBe(true);
    expect(SESSION_ACTIVITY_COOKIE_NAME).toBe("pglms_session_activity");
  });
});
