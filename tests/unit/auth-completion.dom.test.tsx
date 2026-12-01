/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/auth/password-page-shell", () => ({
  PasswordPageShell: ({ title, description, children }: { title: string; description: string; children: ReactNode }) => (
    <main><h1>{title}</h1><p>{description}</p>{children}</main>
  ),
}));

import { AuthCompletion } from "@/components/auth/auth-completion";

describe("dedicated account completion pages", () => {
  it.each([
    ["setup", "Your account is ready", "/login?reason=password-created"],
    ["reset", "Password changed", "/login?reason=password-changed"],
    ["verifyEmail", "Email verified", "/login"],
    ["recoverEmail", "Email address restored", "/login"],
  ] as const)("provides the correct %s receipt and a local sign-in destination", (action, title, destination) => {
    render(<AuthCompletion action={action} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title);
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue to sign in" })).toHaveAttribute("href", destination);
    if (action === "recoverEmail") {
      expect(screen.getByRole("link", { name: "Reset your password" })).toHaveAttribute("href", "/forgot-password");
    }
  });
});
