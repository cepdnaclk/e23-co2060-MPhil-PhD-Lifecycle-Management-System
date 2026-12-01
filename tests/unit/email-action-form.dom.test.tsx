/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { check, apply, getAuth, replace, query } = vi.hoisted(() => ({
  check: vi.fn(), apply: vi.fn(), getAuth: vi.fn(), replace: vi.fn(), query: { value: "" },
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(query.value), useRouter: () => ({ replace }) }));
vi.mock("firebase/auth", () => ({ checkActionCode: check, applyActionCode: apply }));
vi.mock("@/lib/firebase/client", () => ({ getFirebaseClientAuth: getAuth }));

import { EmailActionForm } from "@/components/auth/email-action-form";

beforeEach(() => {
  vi.resetAllMocks();
  getAuth.mockReturnValue({ name: "configured-project" });
  apply.mockResolvedValue(undefined);
});

describe("email verification and restoration", () => {
  it.each([
    ["verifyEmail", "VERIFY_EMAIL", "Verify email address", "/email-verified"],
    ["recoverEmail", "RECOVER_EMAIL", "Restore email address", "/email-restored"],
  ] as const)("checks %s without consuming it and applies it only after confirmation", async (action, operation, label, destination) => {
    query.value = `mode=${action}&oobCode=email-code&apiKey=untrusted&email=untrusted@example.com`;
    check.mockResolvedValue({ operation, data: { email: "verified@example.com" } });
    render(<EmailActionForm action={action} />);
    const confirm = await screen.findByRole("button", { name: label });
    expect(check).toHaveBeenCalledWith({ name: "configured-project" }, "email-code");
    expect(screen.getByText("verified@example.com")).toBeInTheDocument();
    expect(screen.queryByText("untrusted@example.com")).not.toBeInTheDocument();
    expect(apply).not.toHaveBeenCalled();
    await userEvent.click(confirm);
    await waitFor(() => expect(replace).toHaveBeenCalledWith(destination));
    expect(apply).toHaveBeenCalledExactlyOnceWith({ name: "configured-project" }, "email-code");
  });

  it.each(["", "mode=recoverEmail&oobCode=code", "mode=verifyEmail&oobCode=code&oobCode=second"])("rejects missing, wrong-mode or duplicate parameters before contacting Firebase: %s", (value) => {
    query.value = value;
    render(<EmailActionForm action="verifyEmail" />);
    expect(screen.getByRole("alert")).toHaveTextContent("missing, expired");
    expect(check).not.toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalled();
  });

  it("rejects an operation mismatch returned by Firebase", async () => {
    query.value = "mode=verifyEmail&oobCode=code";
    check.mockResolvedValue({ operation: "RECOVER_EMAIL", data: { email: "verified@example.com" } });
    render(<EmailActionForm action="verifyEmail" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("does not match this action");
    expect(screen.queryByRole("button", { name: "Verify email address" })).not.toBeInTheDocument();
    expect(apply).not.toHaveBeenCalled();
  });

  it("allows checking again after a temporary network error", async () => {
    query.value = "mode=verifyEmail&oobCode=code";
    check.mockRejectedValueOnce({ code: "auth/network-request-failed" }).mockResolvedValueOnce({ operation: "VERIFY_EMAIL", data: { email: "verified@example.com" } });
    render(<EmailActionForm action="verifyEmail" />);
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Verify email address" })).toBeInTheDocument();
    expect(apply).not.toHaveBeenCalled();
  });

  it("handles an expired code during confirmation without claiming success", async () => {
    query.value = "mode=recoverEmail&oobCode=code";
    check.mockResolvedValue({ operation: "RECOVER_EMAIL", data: { email: "restored@example.com" } });
    apply.mockRejectedValue({ code: "auth/expired-action-code", message: "provider diagnostics" });
    render(<EmailActionForm action="recoverEmail" />);
    await userEvent.click(await screen.findByRole("button", { name: "Restore email address" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("expired");
    expect(screen.getByRole("alert")).not.toHaveTextContent("provider diagnostics");
    expect(replace).not.toHaveBeenCalled();
  });
});
