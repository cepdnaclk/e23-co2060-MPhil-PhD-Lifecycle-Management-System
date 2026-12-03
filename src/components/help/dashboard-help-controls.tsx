"use client";

import Link from "next/link";
import { CircleHelp, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";

import { Dialog, DialogTrigger } from "@/components/ui/dialog";
import { useSidebar } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DASHBOARD_HELP_PATH } from "@/lib/help/contract";
import type { DashboardRole } from "@/types/dashboard";
import { AssistantScene } from "./assistant/assistant-scene";
import styles from "./dashboard-help-controls.module.css";

export function DashboardHelpControls({ role }: { role: DashboardRole }) {
  const { openMobile, state } = useSidebar();
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  return (
    <div className={styles.controls} data-help-controls=""
      data-development={process.env.NODE_ENV === "development" || undefined}
      data-sidebar-expanded={state === "expanded" || undefined} hidden={openMobile}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Link aria-label="Help" className={styles.launcher} href={DASHBOARD_HELP_PATH} prefetch={false}>
            <CircleHelp aria-hidden="true" size={22} />
          </Link>
        </TooltipTrigger>
        <TooltipContent side="right">Help</TooltipContent>
      </Tooltip>
      <Dialog open={open} onOpenChange={setOpen}>
        <Tooltip>
          <TooltipTrigger asChild>
            <DialogTrigger asChild>
              <button type="button" aria-label="AI Assistant" className={styles.launcher} disabled={!ready}>
                <Sparkles aria-hidden="true" size={22} />
              </button>
            </DialogTrigger>
          </TooltipTrigger>
          <TooltipContent side="right">AI Assistant</TooltipContent>
        </Tooltip>
        <AssistantScene role={role} open={open} onOpenChange={setOpen} />
      </Dialog>
    </div>
  );
}
