import type { Metadata } from "next";
import { Suspense } from "react";
import { EmailActionForm } from "@/components/auth/email-action-form";
import { PasswordPageShell } from "@/components/auth/password-page-shell";

export const metadata: Metadata = {
  title: "Verify your email | PGSMS",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function VerifyEmailPage() {
  return (
    <PasswordPageShell title="Verify your email" description="Complete the email verification for your PGSMS sign-in account.">
      <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Checking your email link...</p>}><EmailActionForm action="verifyEmail" /></Suspense>
    </PasswordPageShell>
  );
}
