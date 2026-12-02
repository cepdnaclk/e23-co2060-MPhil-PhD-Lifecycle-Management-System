import type { Metadata } from "next";
import { Suspense } from "react";
import { EmailActionForm } from "@/components/auth/email-action-form";
import { PasswordPageShell } from "@/components/auth/password-page-shell";

export const metadata: Metadata = {
  title: "Restore your email | PGSMS",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function RecoverEmailPage() {
  return (
    <PasswordPageShell title="Restore your email" description="Undo a change to the email address used to sign in to your PGSMS account.">
      <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Checking your email link...</p>}><EmailActionForm action="recoverEmail" /></Suspense>
    </PasswordPageShell>
  );
}
