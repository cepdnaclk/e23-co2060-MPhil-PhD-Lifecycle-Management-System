"use client";

import Link from "next/link";
import { CircleHelp } from "lucide-react";

import { useSidebar } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DASHBOARD_HELP_PATH } from "@/lib/help/contract";
import styles from "./dashboard-help-controls.module.css";

export function DashboardHelpControls() {
  const { openMobile, state } = useSidebar();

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
    </div>
  );
}
