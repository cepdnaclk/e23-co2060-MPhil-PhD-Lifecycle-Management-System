import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PasswordPageShell } from "@/components/auth/password-page-shell";
import { Button } from "@/components/ui/button";
import { WorkflowFeedback } from "@/components/ui/workflow-feedback";
import { emailActionDestination } from "@/lib/auth/email-actions";

export const metadata: Metadata = {
  title: "Complete your account action | PGSMS",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function AuthActionPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const values = await searchParams;
  const query = new URLSearchParams();
  for (const key of ["mode", "oobCode", "continueUrl"]) {
    const value = values[key];
    if (Array.isArray(value)) value.forEach((entry) => query.append(key, entry));
    else if (value !== undefined) query.set(key, value);
  }
  const destination = emailActionDestination(query, process.env.APP_BASE_URL ?? "http://localhost:3000");
  if (destination) redirect(destination);

  return (
    <PasswordPageShell title="Check your account link" description="Use the complete link from the latest email sent to you by PGSMS.">
      <div className="space-y-5">
        <WorkflowFeedback error="This account link is incomplete or uses an unsupported action. Open the latest email, or contact your postgraduate office for help." />
        <Button asChild className="h-auto min-h-11 w-full whitespace-normal text-center"><Link href="/forgot-password">Request a new password link</Link></Button>
        <Button asChild variant="link" className="h-auto w-full whitespace-normal text-center"><Link href="/login">Back to sign in</Link></Button>
      </div>
    </PasswordPageShell>
  );
}
