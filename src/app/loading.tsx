"use client";

import { usePathname } from "next/navigation";

import { DashboardPageLoading } from "@/components/dashboard/dashboard-page-loading";
import { LoadingScreen } from "@/components/ui/loading-screen";

export default function Loading() {
  // The root fallback can stream before the dashboard boundary is available.
  const pathname = usePathname();
  if (pathname === "/dashboard" || pathname.startsWith("/dashboard/")) {
    return <DashboardPageLoading />;
  }

  return <LoadingScreen />;
}
