/**
 * @vitest-environment jsdom
 */

import "@testing-library/jest-dom/vitest";

import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const push = vi.fn();
const refresh = vi.fn();
const query = new URLSearchParams();
const fetchMock = vi.fn<typeof fetch>();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push,
    refresh,
  }),
  useSearchParams: () => query,
}));

vi.mock("@/lib/firebase/client", () => ({
  signInWithEmailPassword: vi.fn(),
  getUserIdTokenResult: vi.fn(),
  signOutUser: vi.fn(),
}));

import { LoginForm } from "@/components/auth/login-form";
import {
  getUserIdTokenResult,
  signInWithEmailPassword,
  signOutUser,
} from "@/lib/firebase/client";

describe("LoginForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    query.delete("next");
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });

  it("always links to password recovery from sign-in", () => {
    render(<LoginForm />);
    expect(screen.getByRole("link", { name: "Forgot password?" })).toHaveAttribute("href", "/forgot-password");
  });

  it("keeps password entry uninterrupted and recovery after Sign in", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    screen.getByTestId("login-email").focus();
    await user.tab();
    expect(screen.getByTestId("login-password")).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Show password" })).toHaveFocus();
    await user.tab();
    expect(screen.getByTestId("login-submit")).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("link", { name: "Forgot password?" })).toHaveFocus();
  });

  it("keeps credentials out of native form serialization", async () => {
    render(<LoginForm />);

    const form = screen.getByTestId("login-form");
    const emailField = screen.getByTestId("login-email");
    const passwordField = screen.getByTestId("login-password");

    expect(form).toHaveAttribute("method", "post");
    expect(emailField).not.toHaveAttribute("name");
    expect(passwordField).not.toHaveAttribute("name");

    await waitFor(() => {
      expect(form).toHaveAttribute("data-hydrated", "true");
      expect(screen.getByTestId("login-submit")).toBeEnabled();
    });

    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
  });

  it.each([
    [null, "/dashboard/student"],
    ["/dashboard/calendar", "/dashboard/calendar"],
    ["/dashboard/calendar?date=2032-02-29", "/dashboard/calendar?date=2032-02-29"],
    ["/dashboard/calendar?date=2031-02-29", "/dashboard/student"],
    ["/dashboard/calendar?date=2200-01-01", "/dashboard/student"],
    ["/dashboard/calendar?date=1900-12-31", "/dashboard/student"],
    ["/dashboard/calendar?date=2032-02-29&next=/other", "/dashboard/student"],
    ["//other.test/dashboard/calendar", "/dashboard/student"],
    ["/dashboard/messages", "/dashboard/messages"],
    ["/dashboard/help", "/dashboard/help"],
    ["/dashboard/account/profile", "/dashboard/account/profile"],
  ])("resolves the permitted destination after login for %s", async (next, expected) => {
    if (next) query.set("next", next);
    const user = userEvent.setup();
    const mockFirebaseUser = {
      getIdToken: vi.fn().mockResolvedValue("id-token-1"),
    };

    vi.mocked(signInWithEmailPassword).mockResolvedValue({
      user: mockFirebaseUser,
    } as never);
    vi.mocked(getUserIdTokenResult).mockResolvedValue({
      claims: { role: "STUDENT" },
    } as never);
    fetchMock.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ ok: true, role: "STUDENT" }),
    } as never);

    render(<LoginForm />);

    await user.type(screen.getByTestId("login-email"), "student@example.com");
    await user.type(screen.getByTestId("login-password"), "password123");
    await user.click(screen.getByTestId("login-submit"));

    await waitFor(() => {
      expect(push).toHaveBeenCalledWith(expected);
    });
    expect(screen.getByRole("status")).toHaveTextContent("Signing in...");
    expect(document.querySelectorAll("[data-loader-ring]")).toHaveLength(2);
    expect(document.querySelector('[data-slot="skeleton"]')).not.toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
  });

  it("routes a Head of Department claim only to the HOD workspace", async () => {
    const user = userEvent.setup();
    const mockFirebaseUser = {
      getIdToken: vi.fn().mockResolvedValue("id-token-hod"),
    };

    vi.mocked(signInWithEmailPassword).mockResolvedValue({
      user: mockFirebaseUser,
    } as never);
    vi.mocked(getUserIdTokenResult).mockResolvedValue({
      claims: { role: "HOD" },
    } as never);
    fetchMock.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ ok: true, role: "HOD" }),
    } as never);

    render(<LoginForm />);

    await user.type(screen.getByTestId("login-email"), "hod@example.com");
    await user.type(screen.getByTestId("login-password"), "password123");
    await user.click(screen.getByTestId("login-submit"));

    await waitFor(() => {
      expect(push).toHaveBeenCalledWith("/dashboard/hod");
    });
  });

  it("shows a user-not-found message from Firebase", async () => {
    const user = userEvent.setup();

    vi.mocked(signInWithEmailPassword).mockRejectedValue({
      code: "auth/user-not-found",
    } as never);

    render(<LoginForm />);

    await user.type(screen.getByTestId("login-email"), "missing@example.com");
    await user.type(screen.getByTestId("login-password"), "password123");
    await user.click(screen.getByTestId("login-submit"));

    await waitFor(() => {
      expect(
        screen.getByText("No account was found for that email address."),
      ).toBeInTheDocument();
    });
  });

  it("shows a wrong-password message from Firebase", async () => {
    const user = userEvent.setup();

    vi.mocked(signInWithEmailPassword).mockRejectedValue({
      code: "auth/wrong-password",
    } as never);

    render(<LoginForm />);

    await user.type(screen.getByTestId("login-email"), "student@example.com");
    await user.type(screen.getByTestId("login-password"), "wrongpass");
    await user.click(screen.getByTestId("login-submit"));

    await waitFor(() => {
      expect(
        screen.getByText("The password you entered is incorrect."),
      ).toBeInTheDocument();
    });
  });

  it("lets the user show and hide the typed password", async () => {
    const user = userEvent.setup();

    render(<LoginForm />);

    const passwordField = screen.getByTestId("login-password");

    expect(passwordField).toHaveAttribute("type", "password");

    await user.type(passwordField, "password123");
    await user.click(screen.getByRole("button", { name: "Show password" }));

    expect(passwordField).toHaveAttribute("type", "text");
    expect(passwordField).toHaveValue("password123");

    await user.click(screen.getByRole("button", { name: "Hide password" }));

    expect(passwordField).toHaveAttribute("type", "password");
  });

  it("blocks redirection for an inactive user account", async () => {
    const user = userEvent.setup();
    const mockFirebaseUser = {
      getIdToken: vi.fn().mockResolvedValue("id-token-2"),
    };

    vi.mocked(signInWithEmailPassword).mockResolvedValue({
      user: mockFirebaseUser,
    } as never);
    vi.mocked(getUserIdTokenResult).mockResolvedValue({
      claims: { role: "SUPERVISOR" },
    } as never);
    fetchMock.mockResolvedValue({
      ok: false,
      json: vi.fn().mockResolvedValue({
        error: "Your account is inactive. Please contact an administrator.",
      }),
    } as never);

    render(<LoginForm />);

    await user.type(screen.getByTestId("login-email"), "inactive@example.com");
    await user.type(screen.getByTestId("login-password"), "password123");
    await user.click(screen.getByTestId("login-submit"));

    await waitFor(() => {
      expect(
        screen.getByText(
          "Your account is inactive. Please contact an administrator.",
        ),
      ).toBeInTheDocument();
    });

    expect(signOutUser).toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });
});
