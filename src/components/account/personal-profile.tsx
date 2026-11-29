"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { UserRound } from "lucide-react";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WorkflowFeedback } from "@/components/ui/workflow-feedback";
import { accountFetch, notifyAccountChanged } from "@/lib/account/client";
import { accountDisplayName, type AccountIdentity } from "@/lib/account/model";
import { preferredNameSchema } from "@/lib/account/schemas";
import { AccountAvatar } from "./account-avatar";
import { AvatarEditor } from "./avatar-editor";

export function PersonalProfile({ identity: initial, avatarEnabled, settingsAvailable = true }: {
  identity: AccountIdentity; avatarEnabled: boolean; settingsAvailable?: boolean;
}) {
  const [identity, setIdentity] = useState(initial);
  const [preferredName, setPreferredName] = useState(initial.preferredName ?? "");
  const [nameError, setNameError] = useState("");
  const [nameSuccess, setNameSuccess] = useState("");
  const [saving, setSaving] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const dirty = preferredName !== (identity.preferredName ?? "");

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    function warnOnNavigation(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (link && link.target !== "_blank" && link.pathname !== location.pathname &&
          !window.confirm("Discard the unsaved preferred name?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", warnOnNavigation, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", warnOnNavigation, true);
    };
  }, [dirty]);

  function applyIdentity(value: AccountIdentity) {
    setIdentity(value);
    notifyAccountChanged(value);
  }

  async function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !dirty) return;
    setNameSuccess("");
    setNameError("");
    const result = preferredNameSchema.safeParse(preferredName);
    if (!result.success) {
      setNameError(result.error.issues[0]?.message ?? "Enter a valid name.");
      nameInput.current?.focus();
      return;
    }
    setSaving(true);
    try {
      const updated = await accountFetch<AccountIdentity>("/api/account/profile", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preferredName: result.data }),
      });
      applyIdentity(updated);
      setPreferredName(updated.preferredName ?? "");
      setNameSuccess(updated.preferredName ? "Preferred name saved." : "Your official name will be used.");
    } catch (error) {
      setNameError(error instanceof Error ? error.message : "Unable to save your name.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {settingsAvailable && <Card>
        <CardHeader>
          <CardTitle>Personal profile</CardTitle>
          <CardDescription>{avatarEnabled
            ? "Choose how your name and picture appear in your own account."
            : "Choose how your name appears in your own account."}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {avatarEnabled
            ? <AvatarEditor identity={identity} onSaved={applyIdentity} />
            : <AccountAvatar name={accountDisplayName(identity)} className="h-16 w-16 text-lg" />}
          <form onSubmit={saveName} className="space-y-3 border-t pt-4" aria-busy={saving}>
            <Label htmlFor="account-preferred-name">Preferred name</Label>
            <Input ref={nameInput} id="account-preferred-name" value={preferredName} maxLength={80}
              disabled={saving} aria-describedby="account-name-help"
              onChange={(event) => { setPreferredName(event.target.value); setNameSuccess(""); setNameError(""); }}
              autoComplete="off" />
            <p id="account-name-help" className="text-sm text-muted-foreground">
              Used in your account and dashboard header. Clear the field to use your official name.
            </p>
            <WorkflowFeedback error={nameError} success={nameSuccess} />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={!dirty || saving}>{saving ? "Saving…" : "Save changes"}</Button>
              {dirty && <Button type="button" variant="outline" disabled={saving}
                onClick={() => setDiscardOpen(true)}>Cancel</Button>}
            </div>
          </form>
        </CardContent>
      </Card>}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><UserRound aria-hidden="true" className="h-4 w-4" />Official identity</CardTitle>
          <CardDescription>Contact your postgraduate office to correct these details.</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 sm:grid-cols-2 [overflow-wrap:anywhere]">
            <div><dt className="text-sm text-muted-foreground">Official name</dt><dd>{identity.officialName}</dd></div>
            <div><dt className="text-sm text-muted-foreground">Primary email</dt><dd>{identity.email}</dd></div>
          </dl>
        </CardContent>
      </Card>
      <Dialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Discard preferred name changes?</DialogTitle>
            <DialogDescription>Your previously saved name will still be used.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDiscardOpen(false)}>Keep editing</Button>
            <Button onClick={() => { setPreferredName(identity.preferredName ?? ""); setNameError(""); setDiscardOpen(false); nameInput.current?.focus(); }}>Discard changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
