import Link from "next/link";
import { CheckCircle2 } from "lucide-react";

import { PasswordPageShell } from "@/components/auth/password-page-shell";
import { Button } from "@/components/ui/button";

const content = {
  setup: {
    title: "Your account is ready",
    description: "Your password has been created. You can now sign in to PGSMS.",
    detail: "Use the email address that received your welcome message and the password you just created. You will be taken to the workspace for your assigned role.",
    signInUrl: "/login?reason=password-created",
  },
  reset: {
    title: "Password changed",
    description: "Your password has been reset. You can now sign in with your new password.",
    detail: "Use your usual sign-in email and your new password. Your previous password will no longer work.",
    signInUrl: "/login?reason=password-changed",
  },
  verifyEmail: {
    title: "Email verified",
    description: "Your email verification is complete. Continue to sign in to PGSMS.",
    detail: "Sign in using your assigned account. Contact your postgraduate office if you need help accessing your workspace.",
    signInUrl: "/login",
  },
  recoverEmail: {
    title: "Email address restored",
    description: "Your previous sign-in email address has been restored.",
    detail: "If you did not request the email change, reset your password before signing in. Contact your postgraduate office if your institutional email also needs updating.",
    signInUrl: "/login",
  },
} as const;

export function AuthCompletion({ action }: { action: keyof typeof content }) {
  const details = content[action];
  return (
    <PasswordPageShell title={details.title} description={details.description}>
      <div className="space-y-5">
        <div role="status" className="rounded-xl border border-primary/20 bg-primary/5 p-4 text-center dark:bg-surface-inset">
          <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-primary" aria-hidden="true" />
          <p className="text-sm leading-6 text-foreground">{details.detail}</p>
        </div>
        {action === "recoverEmail" && (
          <Button asChild variant="outline" className="h-auto min-h-11 w-full whitespace-normal text-center">
            <Link href="/forgot-password">Reset your password</Link>
          </Button>
        )}
        <Button asChild className="h-11 w-full"><Link href={details.signInUrl}>Continue to sign in</Link></Button>
        <p className="text-center text-xs leading-5 text-muted-foreground">You can close this page after signing in.</p>
      </div>
    </PasswordPageShell>
  );
}
