// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { authenticate, update, validate, ready, credential } = vi.hoisted(() => ({
  authenticate: vi.fn(), update: vi.fn(), validate: vi.fn(), ready: vi.fn(), credential: vi.fn(),
}));
vi.mock("firebase/auth", () => ({
  EmailAuthProvider: { credential },
  reauthenticateWithCredential: authenticate, updatePassword: update, validatePassword: validate,
}));
vi.mock("@/lib/firebase/client", () => ({
  getFirebaseClientAuth: () => ({
    authStateReady: ready,
    currentUser: { email: "fixture@example.test", providerData: [{ providerId: "password" }] },
  }),
}));
import { AccountSecurity } from "@/components/account/account-security";

function fillPasswordForm() {
  fireEvent.change(screen.getByLabelText("Current password", { exact: true }), { target: { value: "old-fixture-password" } });
  fireEvent.change(screen.getByLabelText("New password", { exact: true }), { target: { value: "new-fixture-password" } });
  fireEvent.change(screen.getByLabelText("Confirm password", { exact: true }), { target: { value: "new-fixture-password" } });
  fireEvent.click(screen.getByRole("button", { name: "Change password" }));
}

describe("authenticated Firebase password controls", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    validate.mockResolvedValue({ isValid: true });
    credential.mockReturnValue({ fixture: true });
  });

  it("keeps the form hidden until configured", () => {
    render(<AccountSecurity email="fixture@example.test" passwordChangeEnabled={false} />);
    expect(screen.queryByRole("button", { name: "Change password" })).not.toBeInTheDocument();
  });

  it("enforces Firebase policy and reports unsupported passwords", async () => {
    validate.mockResolvedValue({ isValid: false, containsNumericCharacter: false });
    render(<AccountSecurity email="fixture@example.test" passwordChangeEnabled />);
    fillPasswordForm();
    expect(await screen.findByRole("alert")).toHaveTextContent("number");
    expect(authenticate).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it("requires reauthentication success and does not expose raw provider errors", async () => {
    authenticate.mockRejectedValue({ code: "auth/invalid-credential", message: "provider details" });
    render(<AccountSecurity email="fixture@example.test" passwordChangeEnabled />);
    fillPasswordForm();
    expect(await screen.findByRole("alert")).toHaveTextContent("The current password could not be verified.");
    expect(update).not.toHaveBeenCalled();
  });

  it("calls the provider update only after current password reauthentication", async () => {
    // Leave the provider response pending to isolate the ordering from browser navigation.
    update.mockImplementation(() => new Promise(() => undefined));
    render(<AccountSecurity email="fixture@example.test" passwordChangeEnabled />);
    fillPasswordForm();
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(credential).toHaveBeenCalledWith("fixture@example.test", "old-fixture-password");
    expect(authenticate.mock.invocationCallOrder[0]).toBeLessThan(update.mock.invocationCallOrder[0]);
  });
});
