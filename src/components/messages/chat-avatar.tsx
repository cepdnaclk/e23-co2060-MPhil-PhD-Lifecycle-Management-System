"use client";

import { useState } from "react";
import { UsersRound } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AppUserRole } from "@/types/auth";

export const chatRoleNames: Record<AppUserRole, string> = {
  STUDENT: "Student", SUPERVISOR: "Supervisor", EXAMINER: "Examiner", ADMINISTRATOR: "Administrator", HOD: "Head of Department",
};

const avatarColors = [
  "bg-primary/12 text-primary",
  "bg-amber-500/15 text-amber-900 dark:text-amber-200",
  "bg-teal-600/12 text-teal-800 dark:text-teal-200",
  "bg-sky-500/15 text-sky-900 dark:text-sky-200",
];

export function ChatAvatar({ name, group, photo, online, className }: {
  name: string; group?: boolean; photo?: string; online?: boolean; className?: string;
}) {
  const [brokenPhoto, setBrokenPhoto] = useState<string>();
  const initials = name.trim().split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0]?.toLocaleUpperCase()).join("");
  const color = avatarColors[(name.codePointAt(0) ?? 0) % avatarColors.length];
  return (
    <span className={cn("relative flex size-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold", color, className)}>
      {photo && brokenPhoto !== photo
        // The session-protected group image is fetched directly by the browser.
        // eslint-disable-next-line @next/next/no-img-element
        ? <img className="size-full rounded-full object-cover" src={photo} alt="" onError={() => setBrokenPhoto(photo)} />
        : group ? <UsersRound className="size-[48%]" aria-hidden /> : <span aria-hidden>{initials}</span>}
      {online !== undefined && <span className={cn("absolute right-0 bottom-0 size-3 rounded-full border-2 border-card", online ? "bg-emerald-500" : "bg-muted-foreground/55")}>
        <span className="sr-only">{online ? "Online in Messages" : "Offline in Messages"}</span>
      </span>}
    </span>
  );
}
