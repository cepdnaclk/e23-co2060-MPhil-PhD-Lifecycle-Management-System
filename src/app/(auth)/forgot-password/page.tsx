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
  return (
    <PasswordPageShell title="Forgot your password?" description="Enter your sign-in email and we will send you a secure link to reset your password.">
      <ForgotPasswordForm enabled={!!passwordRecoveryOrigin()} />
    </PasswordPageShell>
  );
}
