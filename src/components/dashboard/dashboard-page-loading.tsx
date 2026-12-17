"use client";

import { usePathname } from "next/navigation";
import { CalendarSkeleton } from "@/components/calendar/calendar-skeleton";
import { DASHBOARD_ROLES } from "@/types/dashboard";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DashboardSkeletonGrid,
  LoadingStatus,
  RecordSkeleton,
  SkeletonHeading,
  SkeletonRows,
} from "./dashboard-skeletons";

export function DashboardPageLoading() {
  const pathname = usePathname();
  const [, , role, section] = pathname.split("/");
  const inRoleLayout = DASHBOARD_ROLES.some((name) => name === role);
  const split = section === "assignments" ||
    (role === "student" && ["ethics", "proposals", "progress-reports"].includes(section));

  return (
    <div data-dashboard-page-loading className={cn(!inRoleLayout && "p-4 sm:p-8")}>
      {inRoleLayout && !section ? (
        <DashboardSkeletonGrid student={role === "student"} />
      ) : role === "calendar" ? (
        <CalendarSkeleton />
      ) : (
        <LoadingStatus label="Loading dashboard content" className="space-y-6">
          <SkeletonHeading />
          {role === "messages" ? (
            <div className="grid gap-5 rounded-2xl border bg-card p-4 md:grid-cols-[18rem_1fr]">
              <SkeletonRows avatar />
              <Skeleton className="hidden h-80 md:block" />
            </div>
          ) : (
            <div className={cn("grid gap-6", split && "lg:grid-cols-2")}>
              <RecordSkeleton columns={!split} />
              {split && <RecordSkeleton />}
            </div>
          )}
        </LoadingStatus>
      )}
    </div>
  );
}
