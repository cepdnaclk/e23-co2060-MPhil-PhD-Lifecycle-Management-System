"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WorkflowFeedback } from "@/components/ui/workflow-feedback";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { accountFetch } from "@/lib/account/client";

export function PasswordRecovery({ initialEmail = "" }: { initialEmail?: string }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working || message) return;
    setError("");
    setWorking(true);
    try {
      const result = await accountFetch<{ message: string }>("/api/auth/recovery", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }),
      });
      setMessage(result.message);
    } catch (recoveryError) {
      setError(recoveryError instanceof Error ? recoveryError.message : "Your request could not be sent.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (working) return;
      if (next) { setEmail(initialEmail); setError(""); setMessage(""); }
      setOpen(next);
    }}>
      <DialogTrigger asChild>
        <Button type="button" variant="link" className="h-auto px-0 py-2">Forgot password?</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Reset your password</DialogTitle>
          <DialogDescription>Use your sign-in email. Request a new link if an earlier one expired.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit} aria-busy={working}>
          {!message && (
            <div className="space-y-2">
              <Label htmlFor="account-recovery-email">Email address</Label>
              <Input id="account-recovery-email" type="email" autoComplete="email" maxLength={320}
                value={email} required disabled={working} onChange={(event) => setEmail(event.target.value)} />
            </div>
          )}
          <WorkflowFeedback error={error} success={message} />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={working} onClick={() => setOpen(false)}>{message ? "Done" : "Cancel"}</Button>
            {!message && <Button type="submit" disabled={working}>{working ? "Sending…" : "Send reset link"}</Button>}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
