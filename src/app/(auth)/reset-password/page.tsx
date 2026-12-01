import type { Metadata } from "next";
import { Suspense } from "react";

import { PasswordActionForm } from "@/components/auth/password-action-form";
import { PasswordPageShell } from "@/components/auth/password-page-shell";

export const metadata: Metadata = {
  title: "Reset password | PGSMS",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ResetPasswordPage() {
  return (
    <PasswordPageShell title="Reset your password" description="Choose a new password to securely access your PGSMS account.">
      <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Checking your password link...</p>}>
        <PasswordActionForm purpose="reset" />
      </Suspense>
    </PasswordPageShell>
  );
}
