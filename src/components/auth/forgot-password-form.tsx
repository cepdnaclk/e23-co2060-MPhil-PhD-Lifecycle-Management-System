"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WorkflowFeedback } from "@/components/ui/workflow-feedback";
import { accountFetch } from "@/lib/account/client";

export function ForgotPasswordForm({ enabled }: { enabled: boolean }) {
  const [email, setEmail] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enabled || working || message) return;
    setError("");
    setWorking(true);
    try {
      const result = await accountFetch<{ message: string }>("/api/auth/recovery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      setMessage(result.message);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Your request could not be sent. Try again.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="space-y-5">
      {!enabled ? (
        <p className="rounded-lg border border-border bg-muted/50 p-4 text-sm leading-6" role="status">
          Online password recovery is currently unavailable. Contact your postgraduate office to request a new password link.
          <Link href="/#contact" className="mt-2 block font-semibold text-primary underline underline-offset-4">
            Department contact details
          </Link>
        </p>
      ) : message ? (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold">Check your email</h2>
          <WorkflowFeedback success={message} />
          <p className="text-sm leading-6 text-muted-foreground">
            Open the latest email and follow the link to choose your password. You can also use this process if your new-account setup link has expired.
          </p>
        </div>
      ) : (
        <form onSubmit={submit} method="post" className="space-y-5" aria-busy={working}>
          <div className="space-y-2">
            <Label htmlFor="recovery-email">Email address</Label>
            <Input id="recovery-email" type="email" autoComplete="email" required maxLength={320}
              placeholder="name@eng.pdn.ac.lk" value={email} disabled={working}
              className="h-11 text-base md:text-base" onChange={(event) => setEmail(event.target.value)} />
          </div>
          <WorkflowFeedback error={error} />
          <Button type="submit" disabled={working} className="h-11 w-full">
            {working ? "Sending reset link..." : "Send reset link"}
          </Button>
        </form>
      )}
      <Button asChild variant="link" className="h-auto w-full whitespace-normal text-center">
        <Link href="/login">Back to sign in</Link>
      </Button>
    </div>
  );
}
