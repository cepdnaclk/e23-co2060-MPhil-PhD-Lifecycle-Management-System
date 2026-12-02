"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { confirmPasswordReset, validatePassword, verifyPasswordResetCode } from "firebase/auth";
import { CheckCircle2, LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WorkflowFeedback } from "@/components/ui/workflow-feedback";
import { getFirebaseClientAuth } from "@/lib/firebase/client";
import { AUTH_COMPLETION_PATHS } from "@/lib/auth/email-actions";

type Purpose = "setup" | "reset";
type LinkState = "checking" | "ready" | "invalid" | "unavailable" | "success";

function errorCode(error: unknown) {
  return error && typeof error === "object" && "code" in error ? error.code : "";
}

function isInvalidLink(error: unknown) {
  return ["auth/expired-action-code", "auth/invalid-action-code", "auth/user-disabled", "auth/user-not-found"].includes(String(errorCode(error)));
}

function passwordError(error: unknown) {
  switch (errorCode(error)) {
    case "auth/weak-password":
    case "auth/password-does-not-meet-requirements":
      return "Choose a stronger password that meets the password requirements.";
    case "auth/network-request-failed":
      return "Check your internet connection and try again.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait before trying again.";
    default:
      return "Your password could not be saved. Try again or contact your postgraduate office.";
  }
}

function PasswordField({ id, label, value, onChange }: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex min-w-0 items-center gap-2">
        <Input id={id} type={visible ? "text" : "password"} autoComplete="new-password"
          required minLength={8} maxLength={128} value={value} onChange={(event) => onChange(event.target.value)}
          aria-describedby="password-requirements" className="h-11 min-w-0 text-base md:text-base" />
        <Button type="button" variant="outline" className="h-11 shrink-0 px-3" aria-pressed={visible}
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`} onClick={() => setVisible(!visible)}>
          {visible ? "Hide" : "Show"}
        </Button>
      </div>
    </div>
  );
}

function VerifiedPasswordForm({ purpose, actionCode, validMode }: {
  purpose: Purpose;
  actionCode: string;
  validMode: boolean;
}) {
  const router = useRouter();
  const validLink = !!actionCode && validMode;
  const [state, setState] = useState<LinkState>(validLink ? "checking" : "invalid");
  const [email, setEmail] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!validLink) return;
    let cancelled = false;
    async function verify() {
      try {
        const accountEmail = await verifyPasswordResetCode(getFirebaseClientAuth(), actionCode);
        if (!cancelled) {
          setEmail(accountEmail);
          setState("ready");
        }
      } catch (verificationError) {
        if (!cancelled) setState(isInvalidLink(verificationError) ? "invalid" : "unavailable");
      }
    }
    void verify();
    return () => { cancelled = true; };
  }, [actionCode, validLink, attempt]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working || state !== "ready") return;
    setError("");
    if (password.length < 8 || password.length > 128 || password !== password.trim()) {
      setError("Use 8 to 128 characters with no spaces at the beginning or end.");
      return;
    }
    if (password !== confirmation) {
      setError("The passwords do not match. Enter the same password in both fields.");
      return;
    }

    setWorking(true);
    try {
      const auth = getFirebaseClientAuth();
      const policy = await validatePassword(auth, password);
      if (!policy.isValid) {
        const missing = [
          [policy.meetsMinPasswordLength, "minimum length"],
          [policy.meetsMaxPasswordLength, "maximum length"],
          [policy.containsLowercaseLetter, "a lowercase letter"],
          [policy.containsUppercaseLetter, "an uppercase letter"],
          [policy.containsNumericCharacter, "a number"],
          [policy.containsNonAlphanumericCharacter, "a special character"],
        ] as const;
        const requirements = missing.filter(([met]) => met === false).map(([, label]) => label);
        setError(requirements.length ? `Your password must include: ${requirements.join(", ")}.` : "Choose a password that meets your account's password requirements.");
        return;
      }
      await confirmPasswordReset(auth, actionCode, password);
      setPassword("");
      setConfirmation("");
      setState("success");
      router.replace(AUTH_COMPLETION_PATHS[purpose]);
    } catch (saveError) {
      if (isInvalidLink(saveError)) {
        setPassword("");
        setConfirmation("");
        setState("invalid");
      } else {
        setError(passwordError(saveError));
      }
    } finally {
      setWorking(false);
    }
  }

  if (state === "checking") {
    return (
      <div role="status" className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
        <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        Checking your password link...
      </div>
    );
  }

  if (state === "success") {
    return (
      <div className="space-y-5 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-primary" aria-hidden="true" />
        <WorkflowFeedback success={purpose === "setup" ? "Your password is ready. You can now sign in to PGSMS." : "Your password has been reset. Sign in with your new password."} />
        <Button asChild className="h-11 w-full">
          <Link href={AUTH_COMPLETION_PATHS[purpose]}>Continue</Link>
        </Button>
      </div>
    );
  }

  if (state === "invalid" || state === "unavailable") {
    return (
      <div className="space-y-5">
        <WorkflowFeedback error={state === "invalid"
          ? "This password link is missing, invalid, expired, or has already been used. Open the latest link in your email or request a new one."
          : "We could not check your password link. Check your internet connection and try again."} />
        {state === "unavailable" && (
          <Button type="button" className="h-11 w-full" onClick={() => { setState("checking"); setAttempt((value) => value + 1); }}>Try again</Button>
        )}
        <Button asChild variant={state === "invalid" ? "default" : "outline"} className="h-auto min-h-11 w-full whitespace-normal text-center">
          <Link href="/forgot-password">Request a new password link</Link>
        </Button>
        <Button asChild variant="link" className="h-auto w-full whitespace-normal text-center">
          <Link href="/login">Back to sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} method="post" noValidate className="space-y-5" aria-busy={working}>
      <div className="rounded-lg border border-border bg-muted/50 p-3 text-sm">
        <p className="text-muted-foreground">{purpose === "setup" ? "Set up your account" : "Resetting the password for"}</p>
        <p className="mt-1 font-medium [overflow-wrap:anywhere]">{email}</p>
      </div>
      <fieldset disabled={working} className="min-w-0 space-y-5">
        <PasswordField id="new-password" label={purpose === "setup" ? "Password" : "New password"} value={password} onChange={setPassword} />
        <PasswordField id="confirm-password" label="Confirm password" value={confirmation} onChange={setConfirmation} />
        <p id="password-requirements" className="text-sm leading-6 text-muted-foreground">
          Use 8 to 128 characters with no spaces at the beginning or end. Your account may also require uppercase and lowercase letters, numbers, or symbols.
        </p>
      </fieldset>
      <WorkflowFeedback error={error} />
      <Button type="submit" disabled={working} className="h-11 w-full">
        {working ? "Saving password..." : purpose === "setup" ? "Create password" : "Reset password"}
      </Button>
    </form>
  );
}

export function PasswordActionForm({ purpose }: { purpose: Purpose }) {
  const params = useSearchParams();
  const actionCode = params.get("oobCode") ?? "";
  const validMode = params.get("mode") === "resetPassword" && params.getAll("mode").length === 1 && params.getAll("oobCode").length === 1;
  return <VerifiedPasswordForm key={`${purpose}:${validMode}:${actionCode}`} purpose={purpose} actionCode={actionCode} validMode={validMode} />;
}
