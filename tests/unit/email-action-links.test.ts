import { describe, expect, it } from "vitest";
import { buildAppPasswordActionLink, emailActionDestination, normalizeWelcomePasswordLink } from "@/lib/auth/email-actions";

const origin = "https://pgsms.example";

describe("account email destinations", () => {
  it.each([
    ["resetPassword", "/reset-password"], ["verifyEmail", "/verify-email"], ["recoverEmail", "/recover-email"],
  ])("routes %s to the corresponding local handler without trusting provider configuration from the URL", (mode, path) => {
    const query = new URLSearchParams({ mode, oobCode: "one+time/code", apiKey: "untrusted-key", continueUrl: "https://untrusted.example/" });
    const destination = emailActionDestination(query, origin)!;
    expect(destination.startsWith(`${path}?`)).toBe(true);
    const result = new URL(destination, origin);
    expect(result.origin).toBe(origin);
    expect(result.searchParams.get("oobCode")).toBe("one+time/code");
    expect([...result.searchParams.keys()]).toEqual(["mode", "oobCode"]);
  });

  it("uses account setup only for the application's own setup continuation", () => {
    const params = new URLSearchParams({ mode: "resetPassword", oobCode: "code", continueUrl: `${origin}/account-ready` });
    expect(emailActionDestination(params, origin)).toBe("/set-password?mode=resetPassword&oobCode=code");
    params.set("continueUrl", "https://untrusted.example/account-ready");
    expect(emailActionDestination(params, origin)).toBe("/reset-password?mode=resetPassword&oobCode=code");
  });

  it.each(["", "mode=resetPassword", "mode=signIn&oobCode=code", "mode=resetPassword&mode=verifyEmail&oobCode=code", "mode=resetPassword&oobCode=one&oobCode=two"])("rejects unsupported or ambiguous links: %s", (query) => {
    expect(emailActionDestination(new URLSearchParams(query), origin)).toBeNull();
  });

  it("normalizes only Firebase-hosted welcome action links and preserves their one-time code", () => {
    expect(normalizeWelcomePasswordLink("https://project.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=code&apiKey=key", origin)).toBe(
      `${origin}/set-password?mode=resetPassword&oobCode=code`,
    );
    const applicationLink = `${origin}/set-password?mode=resetPassword&oobCode=code`;
    expect(normalizeWelcomePasswordLink(applicationLink, origin)).toBe(applicationLink);
    const unrelated = "https://example.com/__/auth/action?mode=resetPassword&oobCode=code";
    expect(normalizeWelcomePasswordLink(unrelated, origin)).toBe(unrelated);
  });

  it("rejects unsafe application origins and provider actions that are not password resets", () => {
    const reset = "https://project.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=code";
    expect(() => buildAppPasswordActionLink(reset, "https://user:secret@pgsms.example", "setup")).toThrow("trusted application URL");
    expect(() => buildAppPasswordActionLink("https://project.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=code", origin, "setup")).toThrow("Unable to generate");
  });
});
