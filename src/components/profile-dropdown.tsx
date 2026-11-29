"use client";

import { Popover } from "@base-ui/react/popover";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Settings, Shield, Sun } from "lucide-react";

import { AccountAvatar } from "@/components/account/account-avatar";
import { Button } from "@/components/ui/button";
import { ACCOUNT_CHANGED_EVENT, ACCOUNT_CHANGED_STORAGE, accountFetch } from "@/lib/account/client";
import { ACCOUNT_ROLE_LABELS, accountDisplayName, accountSectionHref, type AccountIdentity } from "@/lib/account/model";
import { secureFetch } from "@/lib/security/client-request";
import { mapAppRoleToDashboardRole, type DashboardRole } from "@/types/dashboard";

const ROLE_LABELS: Record<DashboardRole, string> = {
  student: "Student",
  supervisor: "Supervisor",
  examiner: "Examiner",
  admin: "Administrator",
  hod: "Head of Department",
};

export function ProfileDropdown({ role, initialIdentity }: {
  role: DashboardRole;
  initialIdentity?: AccountIdentity;
}) {
  const [identity, setIdentity] = useState<AccountIdentity | null>(initialIdentity ?? null);
  const [accountAvailable, setAccountAvailable] = useState(Boolean(initialIdentity));
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let sequence = 0;
    function apply(value: AccountIdentity | null, available = true) {
      if (!controller.signal.aborted) {
        const currentIdentity = value && mapAppRoleToDashboardRole(value.role) === role ? value : null;
        setIdentity(currentIdentity);
        setAccountAvailable(Boolean(currentIdentity) && available);
      }
    }
    async function load() {
      const request = ++sequence;
      try {
        const value = await accountFetch<AccountIdentity>("/api/account/identity", { signal: controller.signal });
        if (request === sequence && value?.officialName && value.role) {
          apply(value);
          return;
        }
      } catch {
        if (controller.signal.aborted) return;
      }
      // Preserve the established preview while the account service is unavailable.
      try {
        const fallback = await secureFetch("/api/auth/me", { cache: "no-store", signal: controller.signal });
        const value = fallback.ok ? await fallback.json() : null;
        if (request === sequence) {
          apply(value?.displayName && value.role ? {
            officialName: value.displayName, email: value.email ?? "", role: value.role,
            preferredName: null, avatarUrl: null,
          } : null, false);
        }
      } catch {
        if (request === sequence) apply(null);
      }
    }
    if (!initialIdentity) void load();
    else apply(initialIdentity);
    const onChange = (event: Event) => {
      const value = (event as CustomEvent<AccountIdentity | undefined>).detail;
      if (value) {
        sequence++;
        apply(value);
      } else {
        void load();
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === ACCOUNT_CHANGED_STORAGE) void load();
    };
    window.addEventListener(ACCOUNT_CHANGED_EVENT, onChange);
    window.addEventListener("storage", onStorage);
    return () => {
      controller.abort();
      window.removeEventListener(ACCOUNT_CHANGED_EVENT, onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, [role, initialIdentity]);

  const displayName = identity ? accountDisplayName(identity) : ROLE_LABELS[role];
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={`Open profile panel for ${displayName}`}
        render={
          <Button
            variant="ghost"
            className="relative h-10 w-10 rounded-full"
          />
        }
      >
        <AccountAvatar name={displayName} url={identity?.avatarUrl} className="h-9 w-9 border border-primary/15" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="end" sideOffset={4} collisionPadding={8} className="z-50">
          <Popover.Popup className="grid max-h-[var(--available-height)] w-64 max-w-[var(--available-width)] gap-1.5 overflow-auto rounded-md border bg-popover px-3 py-2.5 text-popover-foreground shadow-md [overflow-wrap:anywhere]">
            <Popover.Title className="text-sm font-medium leading-snug">{displayName}</Popover.Title>
            {identity?.email ? (
              <Popover.Description className="text-xs leading-snug text-muted-foreground">
                {identity.email}
              </Popover.Description>
            ) : null}
            {identity && <p className="text-xs text-muted-foreground">{ACCOUNT_ROLE_LABELS[identity.role]}</p>}
            {accountAvailable && (
                <nav aria-label="Account shortcuts" className="-mx-1.5 mt-1 grid gap-1 border-t pt-2">
                  {([
                    ["overview", "My Account", Settings],
                    ["appearance", "Appearance settings", Sun],
                    ["security", "Account security", Shield],
                  ] as const).map(([section, label, Icon]) => (
                    <Link key={section} href={accountSectionHref(section)} prefetch={false}
                      onClick={() => setOpen(false)}
                      className="flex min-h-9 items-center gap-2 rounded-sm px-2 text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />{label}
                    </Link>
                  ))}
                </nav>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
