"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword, validatePassword } from "firebase/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WorkflowFeedback } from "@/components/ui/workflow-feedback";
import { getFirebaseClientAuth } from "@/lib/firebase/client";

function PasswordField({ id, label, value, onChange, newPassword }: {
  id: string; label: string; value: string; onChange: (value: string) => void; newPassword?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <Input id={id} type={visible ? "text" : "password"} required value={value} maxLength={128}
          autoComplete={newPassword ? "new-password" : "current-password"}
          aria-describedby={newPassword ? "account-password-policy" : undefined}
          onChange={(event) => onChange(event.target.value)} />
        <Button variant="outline" type="button" aria-pressed={visible}
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          onClick={() => setVisible(!visible)}>{visible ? "Hide" : "Show"}</Button>
      </div>
    </div>
  );
}

function passwordError(error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? error.code : "";
  if (code === "auth/wrong-password" || code === "auth/invalid-credential") return "The current password could not be verified.";
  if (code === "auth/too-many-requests") return "Too many attempts. Wait before trying again.";
  if (code === "auth/requires-recent-login" || code === "auth/user-token-expired") return "Sign out, sign in again, and retry.";
  if (code === "auth/network-request-failed") return "Check your connection and retry.";
  return "Your password could not be changed. Try again or contact your postgraduate office.";
}

function ChangePassword({ email }: { email: string }) {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [working, setWorking] = useState(false);
  const [updated, setUpdated] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working || updated) return;
    setError("");
    if (password !== confirmation || password.length < 8 || password !== password.trim() || password === current) {
      setError("Use a different password with at least eight characters, no leading or trailing spaces, and matching confirmation.");
      return;
    }
    setWorking(true);
    try {
      const auth = getFirebaseClientAuth();
      await auth.authStateReady();
      const user = auth.currentUser;
      if (!user?.email || user.email.toLowerCase() !== email.toLowerCase() ||
          !user.providerData.some(({ providerId }) => providerId === "password")) {
        setError("Sign out and sign in with your password before changing it.");
        return;
      }
      const policy = await validatePassword(auth, password);
      if (!policy.isValid) {
        const missing = [
          [policy.meetsMinPasswordLength, "minimum length"],
          [policy.meetsMaxPasswordLength, "maximum length"],
          [policy.containsLowercaseLetter, "lowercase letter"],
          [policy.containsUppercaseLetter, "uppercase letter"],
          [policy.containsNumericCharacter, "number"],
          [policy.containsNonAlphanumericCharacter, "special character"],
        ] as const;
        const requirements = missing.filter(([met]) => met === false).map(([, label]) => label);
        setError(requirements.length ? `Check these password requirements: ${requirements.join(", ")}.` : "Choose a password that meets the provider’s requirements.");
        return;
      }
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, current));
      await updatePassword(user, password);
      setUpdated(true);
      setCurrent("");
      setPassword("");
      setConfirmation("");
      window.location.replace("/logout?passwordChanged=1");
    } catch (changeError) {
      setError(passwordError(changeError));
    } finally {
      setWorking(false);
    }
  }

  return (
    <Card>
      <CardHeader><CardTitle>Change password</CardTitle><CardDescription>Changing your password requires signing in again.</CardDescription></CardHeader>
      <CardContent>
        <form onSubmit={submit} className="max-w-md space-y-4" aria-busy={working}>
          <fieldset disabled={working || updated} className="space-y-4">
            <PasswordField id="account-current-password" label="Current password" value={current} onChange={setCurrent} />
            <PasswordField id="account-new-password" label="New password" value={password} onChange={setPassword} newPassword />
            <PasswordField id="account-confirm-password" label="Confirm password" value={confirmation} onChange={setConfirmation} newPassword />
            <p id="account-password-policy" className="text-sm text-muted-foreground">
              Use at least eight characters and meet your sign-in provider’s password requirements.
            </p>
          </fieldset>
          <WorkflowFeedback error={error} success={updated ? "Password changed. Please sign in again." : null} />
          <Button type="submit" disabled={working || updated}>{working ? "Updating…" : "Change password"}</Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function AccountSecurity({ email, passwordChangeEnabled }: { email: string; passwordChangeEnabled: boolean }) {
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><CardTitle>Security and privacy</CardTitle></CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="[overflow-wrap:anywhere]">
            <p className="font-medium">Sign-in email</p>
            <p>{email}</p>
            <p className="mt-1 text-muted-foreground">Contact your postgraduate office to correct your sign-in address.</p>
          </div>
          <p className="text-muted-foreground">Your preferred name, picture and preferences are visible only to you in your account.</p>
          <Button variant="outline" asChild><Link href="/logout" prefetch={false}>Sign out</Link></Button>
        </CardContent>
      </Card>
      {passwordChangeEnabled && <ChangePassword email={email} />}
    </div>
  );
}
