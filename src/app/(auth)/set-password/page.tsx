import type { Metadata } from "next";
import { Suspense } from "react";

import { PasswordActionForm } from "@/components/auth/password-action-form";
import { PasswordPageShell } from "@/components/auth/password-page-shell";

export const metadata: Metadata = {
  title: "Set up your password | PGSMS",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function SetPasswordPage() {
  return (
    <PasswordPageShell title="Set up your password" description="Welcome to PGSMS. Create a password for your new account to get started.">
      <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Checking your password link...</p>}>
        <PasswordActionForm purpose="setup" />
      </Suspense>
    </PasswordPageShell>
  );
}
