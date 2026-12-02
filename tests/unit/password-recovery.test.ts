import { beforeEach, describe, expect, it, vi } from "vitest";

const { findAccount, generate, send } = vi.hoisted(() => ({ findAccount: vi.fn(), generate: vi.fn(), send: vi.fn() }));
vi.mock("@/lib/firebase/admin", () => ({ generateFirebasePasswordSetupLink: generate }));
vi.mock("@/lib/email", () => ({ sendEmail: send }));
vi.mock("@/lib/prisma/client", () => ({ prisma: { user: { findUnique: findAccount } } }));

import { deliverPasswordRecovery } from "@/lib/account/recovery";

describe("password recovery email destination", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("requests a reset link and includes that destination in both email formats", async () => {
    findAccount.mockResolvedValue({ isActive: true, firebaseUid: "student-uid" });
    generate.mockResolvedValue("https://pgsms.example/reset-password?mode=resetPassword&oobCode=code");
    send.mockResolvedValue({ success: true });
    await deliverPasswordRecovery("student@example.com", "https://pgsms.example");
    expect(generate).toHaveBeenCalledWith("student@example.com", { url: "https://pgsms.example/login" }, "reset");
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
