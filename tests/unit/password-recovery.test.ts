import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { findAccount, generate, send } = vi.hoisted(() => ({ findAccount: vi.fn(), generate: vi.fn(), send: vi.fn() }));
vi.mock("@/lib/firebase/admin", () => ({ generateFirebasePasswordSetupLink: generate }));
vi.mock("@/lib/email", () => ({ sendEmail: send }));
vi.mock("@/lib/prisma/client", () => ({ prisma: { user: { findUnique: findAccount } } }));

import { deliverPasswordRecovery, passwordRecoveryOrigin } from "@/lib/account/recovery";

describe("password recovery availability", () => {
  beforeEach(() => {
    vi.stubEnv("ACCOUNT_PASSWORD_RECOVERY_ENABLED", undefined);
    vi.stubEnv("APP_BASE_URL", "https://pgsms.example/login");
    vi.stubEnv("PUBLIC_RATE_LIMIT_SECRET", "x".repeat(32));
    vi.stubEnv("DATABASE_URL", "postgresql://localhost/pgsms_test");
    vi.stubEnv("SMTP_HOST", "smtp.example.com");
    vi.stubEnv("SMTP_PORT", "587");
    vi.stubEnv("SMTP_USER", "test");
    vi.stubEnv("SMTP_PASS", "test");
    vi.stubEnv("FIREBASE_PROJECT_ID", "test");
    vi.stubEnv("FIREBASE_CLIENT_EMAIL", "admin@example.com");
    vi.stubEnv("FIREBASE_PRIVATE_KEY", "test");
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_API_KEY", "test");
  });

  afterEach(() => { vi.unstubAllEnvs(); });

  it("uses the configured origin by default and respects an explicit opt-out", () => {
    expect(passwordRecoveryOrigin()).toBe("https://pgsms.example");
    vi.stubEnv("ACCOUNT_PASSWORD_RECOVERY_ENABLED", "false");
    expect(passwordRecoveryOrigin()).toBeNull();
    vi.stubEnv("ACCOUNT_PASSWORD_RECOVERY_ENABLED", "true");
    expect(passwordRecoveryOrigin()).toBe("https://pgsms.example");
  });

  it.each([
    ["APP_BASE_URL", "http://localhost:3000"],
    ["APP_BASE_URL", "https://localhost:3000"],
    ["APP_BASE_URL", "https://127.0.0.1"],
    ["APP_BASE_URL", "https://[::1]"],
    ["APP_BASE_URL", "http://pgsms.example"],
    ["APP_BASE_URL", "https://user@pgsms.example"],
    ["PUBLIC_RATE_LIMIT_SECRET", "x".repeat(31)],
    ["DATABASE_URL", ""],
    ["SMTP_PASS", " "],
    ["FIREBASE_PRIVATE_KEY", "replace-me"],
    ["NEXT_PUBLIC_FIREBASE_API_KEY", ""],
  ])("rejects incomplete or untrusted %s even when enabled", (key, value) => {
    vi.stubEnv("ACCOUNT_PASSWORD_RECOVERY_ENABLED", "true");
    vi.stubEnv(key, value);
    expect(passwordRecoveryOrigin()).toBeNull();
  });
});

describe("password recovery email destination", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("requests a reset link and includes that destination in both email formats", async () => {
    findAccount.mockResolvedValue({ isActive: true, firebaseUid: "student-uid" });
    generate.mockResolvedValue("https://pgsms.example/reset-password?mode=resetPassword&oobCode=code");
    send.mockResolvedValue({ success: true });
    await deliverPasswordRecovery("student@example.com", "https://pgsms.example");
    expect(generate).toHaveBeenCalledWith("student@example.com", "https://pgsms.example", "reset");
    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      text: expect.stringContaining("https://pgsms.example/reset-password?mode=resetPassword&oobCode=code"),
      html: expect.stringContaining('href="https://pgsms.example/reset-password?mode=resetPassword&amp;oobCode=code"'),
    }));
  });

  it.each([null, { isActive: false, firebaseUid: "student-uid" }])("does not generate or send links for ineligible accounts", async (account) => {
    findAccount.mockResolvedValue(account);
    await deliverPasswordRecovery("student@example.com", "https://pgsms.example");
    expect(generate).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});
