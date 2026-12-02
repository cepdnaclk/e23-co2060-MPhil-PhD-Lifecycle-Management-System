/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { verify, confirm, validate, getAuth, request, query, replace } = vi.hoisted(() => ({
  verify: vi.fn(), confirm: vi.fn(), validate: vi.fn(), getAuth: vi.fn(), request: vi.fn(),
  query: { value: "mode=resetPassword&oobCode=one-time-code" },
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(query.value), useRouter: () => ({ replace }) }));
vi.mock("firebase/auth", () => ({ verifyPasswordResetCode: verify, confirmPasswordReset: confirm, validatePassword: validate }));
vi.mock("@/lib/firebase/client", () => ({ getFirebaseClientAuth: getAuth }));
vi.mock("@/lib/account/client", () => ({ accountFetch: request }));

import { PasswordActionForm } from "@/components/auth/password-action-form";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

beforeEach(() => {
  vi.resetAllMocks();
  query.value = "mode=resetPassword&oobCode=one-time-code";
  getAuth.mockReturnValue({ name: "configured-project" });
  verify.mockResolvedValue("student@example.com");
  validate.mockResolvedValue({ isValid: true });
  confirm.mockResolvedValue(undefined);
});

async function fillPassword(password = "SecurePassword123!", confirmation = password) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText(/^(New password|Password)$/), password);
  await user.type(screen.getByLabelText("Confirm password"), confirmation);
  return user;
}

describe("emailed password actions", () => {
  it.each(["setup", "reset"] as const)("verifies the code before showing the %s form and saves through Firebase", async (purpose) => {
    render(<PasswordActionForm purpose={purpose} />);
    expect(screen.getByRole("status")).toHaveTextContent("Checking your password link");
    expect(screen.queryByLabelText("Confirm password")).not.toBeInTheDocument();
    const user = await fillPassword();
    expect(verify).toHaveBeenCalledWith({ name: "configured-project" }, "one-time-code");
    expect(screen.getByText("student@example.com")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: purpose === "setup" ? "Create password" : "Reset password" }));
    expect(await screen.findByRole("link", { name: /^Continue$/ })).toHaveAttribute(
      "href", purpose === "setup" ? "/account-ready" : "/password-reset-success",
    );
    expect(replace).toHaveBeenCalledWith(purpose === "setup" ? "/account-ready" : "/password-reset-success");
    expect(confirm).toHaveBeenCalledExactlyOnceWith({ name: "configured-project" }, "one-time-code", "SecurePassword123!");
    expect(screen.queryByLabelText("Confirm password")).not.toBeInTheDocument();
  });

  it.each(["", "mode=verifyEmail&oobCode=code", "mode=resetPassword"])("rejects missing or unsupported action parameters: %s", (value) => {
    query.value = value;
    render(<PasswordActionForm purpose="reset" />);
    expect(screen.getByRole("alert")).toHaveTextContent("missing, invalid, expired");
    expect(screen.getByRole("link", { name: "Request a new password link" })).toHaveAttribute("href", "/forgot-password");
    expect(getAuth).not.toHaveBeenCalled();
  });

  it.each(["auth/expired-action-code", "auth/invalid-action-code"])("offers a fresh link when Firebase rejects a code: %s", async (code) => {
    verify.mockRejectedValue({ code });
    render(<PasswordActionForm purpose="setup" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("already been used");
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Confirm password")).not.toBeInTheDocument();
  });

  it("allows retrying a network failure without declaring the link expired", async () => {
    verify.mockRejectedValueOnce({ code: "auth/network-request-failed" });
    render(<PasswordActionForm purpose="reset" />);
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByLabelText("New password")).toBeInTheDocument();
    expect(verify).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["short", "short", "8 to 128 characters"],
    [" SecurePassword123!", " SecurePassword123!", "no spaces at the beginning or end"],
    ["SecurePassword123!", "DifferentPassword123!", "passwords do not match"],
  ])("rejects invalid password input before contacting Firebase: %s", async (password, confirmation, message) => {
    render(<PasswordActionForm purpose="reset" />);
    const user = await fillPassword(password, confirmation);
    await user.click(screen.getByRole("button", { name: "Reset password" }));
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(validate).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("checks the project's password policy and lets the user reveal their password", async () => {
    validate.mockResolvedValue({ isValid: false, containsUppercaseLetter: false, containsNumericCharacter: false });
    render(<PasswordActionForm purpose="reset" />);
    const user = await fillPassword();
    await user.click(screen.getByRole("button", { name: "Show new password" }));
    expect(screen.getByLabelText("New password")).toHaveAttribute("type", "text");
    await user.click(screen.getByRole("button", { name: "Reset password" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("an uppercase letter, a number");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("handles a link that expires while the user is choosing a password", async () => {
    confirm.mockRejectedValue({ code: "auth/expired-action-code" });
    render(<PasswordActionForm purpose="reset" />);
    const user = await fillPassword();
    await user.click(screen.getByRole("button", { name: "Reset password" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("expired");
    expect(screen.queryByLabelText("Confirm password")).not.toBeInTheDocument();
  });

  it("disables the form during confirmation and allows retrying a failed save", async () => {
    let rejectSave: (error: unknown) => void = () => undefined;
    confirm.mockImplementationOnce(() => new Promise((_, reject) => { rejectSave = reject; }));
    render(<PasswordActionForm purpose="reset" />);
    const user = await fillPassword();
    await user.click(screen.getByRole("button", { name: "Reset password" }));
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText("New password")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Saving password..." })).toBeDisabled();
    rejectSave({ code: "auth/network-request-failed" });
    expect(await screen.findByRole("alert")).toHaveTextContent("internet connection");
    await user.click(screen.getByRole("button", { name: "Reset password" }));
    expect(await screen.findByRole("link", { name: /^Continue$/ })).toBeInTheDocument();
  });
});

describe("requesting a password link", () => {
  it("uses the existing recovery endpoint and shows its generic email receipt", async () => {
    request.mockResolvedValue({ message: "If an eligible account uses this address, a reset link will be sent." });
    render(<ForgotPasswordForm enabled />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Email address"), "student@example.com");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(request).toHaveBeenCalledWith("/api/auth/recovery", expect.objectContaining({ method: "POST", body: JSON.stringify({ email: "student@example.com" }) }));
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Email address")).not.toBeInTheDocument();
  });

  it("explains unavailable recovery without showing a form that cannot submit", () => {
    render(<ForgotPasswordForm enabled={false} />);
    expect(screen.getByRole("status")).toHaveTextContent("Contact your postgraduate office");
    expect(screen.queryByRole("button", { name: "Send reset link" })).not.toBeInTheDocument();
    expect(request).not.toHaveBeenCalled();
  });

  it("shows recovery service errors and keeps the form available", async () => {
    request.mockRejectedValue(new Error("Too many recovery requests. Try again in an hour."));
    render(<ForgotPasswordForm enabled />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Email address"), "student@example.com");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many recovery requests");
    expect(screen.getByRole("button", { name: "Send reset link" })).toBeEnabled();
  });
});
