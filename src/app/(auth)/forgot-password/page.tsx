import type { Metadata } from "next";

import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { PasswordPageShell } from "@/components/auth/password-page-shell";
import { passwordRecoveryOrigin } from "@/lib/account/recovery";

export const metadata: Metadata = {
  title: "Forgot password | PGSMS",
  robots: { index: false, follow: false },
};

// Recovery availability follows the deployment's current server configuration.
export const dynamic = "force-dynamic";

export default function ForgotPasswordPage() {
  const enabled = !!passwordRecoveryOrigin();
  return (
    <PasswordPageShell
      title="Forgot your password?"
      description={enabled
        ? "Enter your sign-in email to request a secure password reset link."
        : "You can still get help with your institutional account."}
    >
      <ForgotPasswordForm enabled={enabled} />
    </PasswordPageShell>
  );
}
