"use client";

import { Popover } from "@base-ui/react/popover";
import { useEffect, useMemo, useState } from "react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { secureFetch } from "@/lib/security/client-request";
import type { DashboardRole } from "@/types/dashboard";

type ProfileIdentity = {
  displayName: string | null;
  email: string | null;
};

const ROLE_LABELS: Record<DashboardRole, string> = {
  student: "Student",
  supervisor: "Supervisor",
  examiner: "Examiner",
  admin: "Administrator",
  hod: "Head of Department",
};

export function ProfileDropdown({ role }: { role: DashboardRole }) {
  const [identity, setIdentity] = useState<ProfileIdentity | null>(null);

  useEffect(() => {
    let active = true;
    void secureFetch("/api/auth/me", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return null;
        return (await response.json()) as ProfileIdentity;
      })
      .then((value) => {
        if (active && value) setIdentity(value);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const displayName = identity?.displayName || ROLE_LABELS[role];
  const initials = useMemo(
    () =>
      displayName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join("") || "U",
    [displayName],
  );

  return (
    <Popover.Root>
      <Popover.Trigger
        openOnHover
        delay={0}
        closeDelay={140}
        aria-label={`Open profile panel for ${displayName}`}
        render={
          <Button
            variant="ghost"
            className="relative h-10 w-10 rounded-full"
          />
        }
      >
        <Avatar className="h-9 w-9 border border-primary/15">
          <AvatarFallback>{initials}</AvatarFallback>
        </Avatar>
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
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
