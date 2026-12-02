"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { applyActionCode, checkActionCode } from "firebase/auth";
import { LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { WorkflowFeedback } from "@/components/ui/workflow-feedback";
import { AUTH_COMPLETION_PATHS, type EmailActionMode } from "@/lib/auth/email-actions";
import { getFirebaseClientAuth } from "@/lib/firebase/client";

function invalidCode(error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? error.code : "";
  return ["auth/expired-action-code", "auth/invalid-action-code", "auth/user-disabled", "auth/user-not-found"].includes(String(code));
}

function VerifiedEmailAction({ action, code, validMode }: { action: EmailActionMode; code: string; validMode: boolean }) {
  const router = useRouter();
  const validLink = !!code && validMode;
  const [state, setState] = useState<"checking" | "ready" | "invalid" | "unavailable" | "success">(validLink ? "checking" : "invalid");
  const [email, setEmail] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const recovering = action === "recoverEmail";

  useEffect(() => {
    if (!validLink) return;
    let cancelled = false;
    async function check() {
      try {
        const info = await checkActionCode(getFirebaseClientAuth(), code);
        if (cancelled) return;
        if (info.operation !== (action === "verifyEmail" ? "VERIFY_EMAIL" : "RECOVER_EMAIL") || !info.data.email) {
          setState("invalid");
          return;
        }
        setEmail(info.data.email);
        setState("ready");
      } catch (checkError) {
        if (!cancelled) setState(invalidCode(checkError) ? "invalid" : "unavailable");
      }
    }
    void check();
    return () => { cancelled = true; };
  }, [action, code, validLink, attempt]);

  async function complete() {
    if (working || state !== "ready") return;
    setWorking(true);
    setError("");
    try {
      await applyActionCode(getFirebaseClientAuth(), code);
      setState("success");
      router.replace(AUTH_COMPLETION_PATHS[action]);
    } catch (applyError) {
      if (invalidCode(applyError)) setState("invalid");
      else setError("This action could not be completed. Check your internet connection and try again.");
    } finally {
      setWorking(false);
    }
  }

  if (state === "checking") return (
    <div role="status" className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
      <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />Checking your email link...
    </div>
  );

  if (state === "success") return (
    <div className="space-y-5">
      <WorkflowFeedback success={recovering ? "Email address restored." : "Email verified."} />
      <Button asChild className="h-11 w-full"><Link href={AUTH_COMPLETION_PATHS[action]}>Continue</Link></Button>
    </div>
  );

  if (state === "invalid" || state === "unavailable") return (
    <div className="space-y-5">
      <WorkflowFeedback error={state === "invalid"
        ? "This email link is missing, expired, already used, or does not match this action. Open the latest email or contact your postgraduate office for a new link."
        : "We could not check your email link. Check your internet connection and try again."} />
      {state === "unavailable" && <Button type="button" className="h-11 w-full" onClick={() => { setState("checking"); setAttempt((value) => value + 1); }}>Try again</Button>}
      <Button asChild variant="outline" className="h-11 w-full"><Link href="/login">Back to sign in</Link></Button>
    </div>
  );

  return (
    <div className="space-y-5" aria-busy={working}>
      <div className="rounded-xl border border-border bg-muted/50 p-4 text-sm leading-6">
        <p className="text-muted-foreground">{recovering ? "Restore this sign-in email" : "Verify this email address"}</p>
        <p className="mt-1 font-semibold [overflow-wrap:anywhere]">{email}</p>
      </div>
      <p className="text-sm leading-6 text-muted-foreground">
        {recovering ? "Confirm that you want to undo the change to your sign-in email address." : "Confirm that this email address belongs to you."}
      </p>
      <WorkflowFeedback error={error} />
      <Button type="button" disabled={working} className="h-11 w-full" onClick={() => void complete()}>
        {working ? "Completing..." : recovering ? "Restore email address" : "Verify email address"}
      </Button>
      <Button asChild variant="link" className="h-auto w-full whitespace-normal text-center"><Link href="/login">Back to sign in</Link></Button>
    </div>
  );
}

export function EmailActionForm({ action }: { action: EmailActionMode }) {
  const params = useSearchParams();
  const code = params.get("oobCode") ?? "";
  const validMode = params.get("mode") === action && params.getAll("mode").length === 1 && params.getAll("oobCode").length === 1;
  return <VerifiedEmailAction key={`${action}:${validMode}:${code}`} action={action} code={code} validMode={validMode} />;
}
