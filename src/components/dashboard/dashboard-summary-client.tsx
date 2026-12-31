"use client";

import { useEffect, useState } from "react";
import useSWR, { SWRConfig } from "swr";
import { RefreshCw } from "lucide-react";

import { DashboardSkeletonGrid } from "@/components/dashboard/dashboard-skeletons";
import { DashboardSummaryPanel } from "@/components/dashboard/dashboard-summary-panel";
import { Button } from "@/components/ui/button";
import { getPageGreetingFormat } from "@/lib/dashboard/workspace-greeting";
import type { DashboardRole, DashboardSummary } from "@/types/dashboard";

async function fetchDashboardSummary(url: string): Promise<DashboardSummary> {
  const response = await fetch(url, {
    credentials: "include",
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });

  if (!response.ok) {
    throw Object.assign(new Error("Failed to load dashboard summary."), { status: response.status });
  }

  const payload = (await response.json()) as {
    summary: DashboardSummary;
  };

  return payload.summary;
}

export function DashboardSummaryClient(props: Parameters<typeof DashboardSummaryContent>[0]) {
  return (
    <SWRConfig key={props.role} value={{ provider: () => new Map() }}>
      <DashboardSummaryContent {...props} />
    </SWRConfig>
  );
}

function DashboardSummaryContent({
  role,
  initialSummary,
  displayName,
}: {
  role: DashboardRole;
  initialSummary: DashboardSummary;
  displayName?: string;
}) {
  const [greetingFormat, setGreetingFormat] = useState(0);
  useEffect(() => {
    setGreetingFormat(getPageGreetingFormat());
  }, []);

  const { data, error, mutate, isLoading, isValidating } = useSWR(
    `/api/dashboard/${role}/summary`,
    fetchDashboardSummary,
    {
      fallbackData: initialSummary,
      refreshInterval: 30000,
      revalidateOnFocus: true,
      errorRetryCount: 2,
      shouldRetryOnError: (failure) => !failure.status || failure.status >= 500,
    },
  );

  if ((isLoading && !data) || (error && isValidating)) {
    return <DashboardSkeletonGrid student={role === "student"} />;
  }

  if (error) {
    return (
      <div className="space-y-4">
        <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/10 px-5 py-5 sm:px-6 dark:border-destructive-border dark:bg-destructive">
          <p className="font-semibold text-destructive-foreground">
            We could not refresh the latest dashboard metrics.
          </p>
          <p className="mt-1 text-sm text-destructive-foreground/80">
            Check your connection and try loading the latest data again.
          </p>
          <Button
            onClick={() => void mutate()}
            variant="outline"
            className="mt-4 border-destructive/30 bg-background text-destructive-foreground hover:bg-destructive/10 dark:border-destructive-border dark:hover:bg-destructive"
          >
            <RefreshCw aria-hidden="true" />
            Retry
          </Button>
        </div>
      </div>
    );
  }

  return (
    <DashboardSummaryPanel
      summary={data ?? initialSummary}
      displayName={displayName}
      greetingFormat={greetingFormat}
    />
  );
}
