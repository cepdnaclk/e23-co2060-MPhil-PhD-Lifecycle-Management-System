"use client";

import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { WorkflowFeedback } from "@/components/ui/workflow-feedback";
import { ACCOUNT_PREFERENCES_EVENT, ACCOUNT_PREFERENCES_STORAGE } from "@/lib/account/appearance";
import { accountFetch, changeAccountPreferences, currentAccountAppearance } from "@/lib/account/client";
import { getLandingOptions, type AccountPreferences } from "@/lib/account/model";
import { previewAccountMotion } from "@/lib/motion";
import { previewAccountTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import type { AppUserRole } from "@/types/auth";

function withBrowserAppearance(settings: AccountPreferences): AccountPreferences {
  const appearance = currentAccountAppearance();
  return appearance ? { ...settings, theme: appearance.theme, motion: appearance.motion } : settings;
}

function usePreferences(initial: AccountPreferences, browserOnly = false) {
  const [prefs, setPrefs] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  useEffect(() => {
    let controller: AbortController | undefined;
    function refresh() {
      setPrefs(withBrowserAppearance);
      if (browserOnly) return;
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      void accountFetch<AccountPreferences>("/api/account/preferences", { signal })
        .then((settings) => { if (!signal.aborted) setPrefs(withBrowserAppearance(settings)); })
        .catch(() => undefined);
    }
    function onStorage(event: StorageEvent) {
      if (event.key === ACCOUNT_PREFERENCES_STORAGE) refresh();
    }
    window.addEventListener(ACCOUNT_PREFERENCES_EVENT, refresh);
    window.addEventListener("storage", onStorage);
    setPrefs(withBrowserAppearance);
    return () => {
      controller?.abort();
      window.removeEventListener(ACCOUNT_PREFERENCES_EVENT, refresh);
      window.removeEventListener("storage", onStorage);
    };
  }, [browserOnly]);

  async function save(changes: Partial<AccountPreferences> | null) {
    if (busy) return false;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const { preferences, savedToAccount } = await changeAccountPreferences(changes, {
        browserOnly,
        preview: () => {
          if (changes?.theme) previewAccountTheme(changes.theme);
          if (changes?.motion) previewAccountMotion(changes.motion);
        },
      });
      setPrefs(withBrowserAppearance(preferences));
      setSuccess(savedToAccount
        ? changes ? "Preference saved." : "Preferences reset."
        : "Appearance changed in this browser. Account sync is unavailable.");
      return true;
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save your preference.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { prefs, save, busy, error, success };
}

export function AccountAppearance({ initial, settingsAvailable = true }: {
  initial: AccountPreferences;
  settingsAvailable?: boolean;
}) {
  const { prefs, save, busy, error, success } = usePreferences(initial, !settingsAvailable);
  return (
    <Card aria-busy={busy}>
      <CardHeader>
        <CardTitle>Appearance and accessibility</CardTitle>
        <CardDescription>{settingsAvailable
          ? "These choices apply throughout PGSMS when you are signed in."
          : "Appearance changes apply in this browser until the account database is updated."}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <fieldset className="space-y-2" disabled={busy}>
          <legend className="mb-2 text-sm font-semibold">Theme</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {([
              ["LIGHT", "Light", Sun], ["DARK", "Dark", Moon], ["SYSTEM", "System default", Monitor],
            ] as const).map(([theme, label, Icon]) => (
              <Button key={theme} variant={prefs.theme === theme ? "secondary" : "outline"}
                className="h-auto min-h-12 justify-start whitespace-normal text-left"
                aria-pressed={prefs.theme === theme} onClick={() => void save({ theme })}>
                <span aria-hidden="true" className={cn(
                  "grid size-6 shrink-0 place-items-center rounded border",
                  theme === "LIGHT" && "bg-background text-foreground dark:bg-foreground dark:text-background",
                  theme === "DARK" && "bg-foreground text-background dark:bg-background dark:text-foreground",
                  theme === "SYSTEM" && "bg-muted text-muted-foreground",
                )}><Icon className="size-3" /></span>
                {label}
              </Button>
            ))}
          </div>
          {prefs.theme === null && <p className="text-sm text-muted-foreground">Using this browser’s appearance until you choose a theme.</p>}
        </fieldset>
        <fieldset className="space-y-2" disabled={busy}>
          <legend className="mb-2 text-sm font-semibold">Motion</legend>
          <div className="flex flex-wrap gap-2">
            {([
              ["SYSTEM", "System default"], ["ON", "Motion enabled"], ["OFF", "Reduced motion"],
            ] as const).map(([motion, label]) => (
              <Button key={motion} variant={prefs.motion === motion ? "secondary" : "outline"}
                className="h-auto min-h-10 whitespace-normal" aria-pressed={prefs.motion === motion}
                onClick={() => void save({ motion })}>{label}</Button>
            ))}
          </div>
          {prefs.motion === null && <p className="text-sm text-muted-foreground">Using this browser’s motion setting until you choose a preference.</p>}
        </fieldset>
        <WorkflowFeedback error={error} success={success} />
      </CardContent>
    </Card>
  );
}

export function ApplicationPreferences({ role, initial }: { role: AppUserRole; initial: AccountPreferences }) {
  const { prefs, save, busy, error, success } = usePreferences(initial);
  const [resetOpen, setResetOpen] = useState(false);
  const options = getLandingOptions(role);
  const canReset = Object.values(prefs).some((value) => value !== null);
  return (
    <Card aria-busy={busy}>
      <CardHeader>
        <CardTitle>Application preferences</CardTitle>
        <CardDescription>Choose where you start and how the desktop navigation opens.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="preferred-landing-page">Default page after sign-in</Label>
          <Select value={prefs.landingPage ?? options[0].path} disabled={busy}
            onValueChange={(value) => void save({ landingPage: value === options[0].path ? null : value })}>
            <SelectTrigger id="preferred-landing-page" className="w-full max-w-md"><SelectValue /></SelectTrigger>
            <SelectContent>{options.map(({ path, label }) => <SelectItem key={path} value={path}>{label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="preferred-desktop-sidebar">Desktop sidebar</Label>
          <Select value={prefs.sidebarExpanded ? "expanded" : "collapsed"} disabled={busy}
            onValueChange={(value) => void save({ sidebarExpanded: value === "expanded" })}>
            <SelectTrigger id="preferred-desktop-sidebar" className="w-full max-w-md"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="collapsed">Open collapsed</SelectItem>
              <SelectItem value="expanded">Open expanded</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {!resetOpen && <WorkflowFeedback error={error} success={success} />}
        <Button variant="outline" disabled={busy || !canReset} onClick={() => setResetOpen(true)}>Reset preferences</Button>
      </CardContent>
      <Dialog open={resetOpen} onOpenChange={(open) => { if (!busy) setResetOpen(open); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset application and appearance preferences?</DialogTitle>
            <DialogDescription>Your theme, motion, default page and desktop sidebar will return to their defaults.</DialogDescription>
          </DialogHeader>
          <WorkflowFeedback error={error} />
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setResetOpen(false)}>Cancel</Button>
            <Button disabled={busy} onClick={() => { void save(null).then((saved) => { if (saved) setResetOpen(false); }); }}>Reset preferences</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
