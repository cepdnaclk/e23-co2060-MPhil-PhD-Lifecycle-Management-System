"use client";

import { useState, useTransition } from "react";
import { Activity, ChevronDown, Clock3, FlaskConical, RefreshCw } from "lucide-react";
import useSWR, { SWRConfig } from "swr";

import { TrafficMonitoringCharts } from "@/components/admin/traffic-monitoring-charts";
import { TrafficOperationsTools } from "@/components/admin/traffic-operations-tools";
import { LoadingStatus, MetricSkeletons } from "@/components/dashboard/dashboard-skeletons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  FRESHNESS_MS,
  TRAFFIC_GROUPS,
  TRAFFIC_WINDOWS,
  type TrafficFilters,
  type TrafficSnapshot,
} from "@/lib/monitoring/traffic-contract";
import { getTrafficSample } from "@/lib/monitoring/traffic-sample";

const REFRESH_MS = 60_000;
const DEFAULT_FILTERS: TrafficFilters = { range: "1h", group: "all" };
const utcDateTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "UTC",
});
const selectClassName =
  "block h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

type AvailableSnapshot = Extract<TrafficSnapshot, { state: "available" }>;

class TrafficReadError extends Error {
  constructor(readonly status: number) {
    super("Traffic data is unavailable.");
  }
}

async function fetchTraffic(url: string): Promise<TrafficSnapshot> {
  const response = await fetch(url, { cache: "no-store", credentials: "same-origin" });
  if (!response.ok) throw new TrafficReadError(response.status);
  return response.json();
}

function formatUtc(iso: string) {
  return `${utcDateTime.format(new Date(iso))} UTC`;
}

function ObservationStatus({ snapshot }: { snapshot: AvailableSnapshot }) {
  const { lastObservationAt, readAt } = snapshot;
  let status = "No observations in retention window";
  if (lastObservationAt) {
    status = Date.parse(readAt) - Date.parse(lastObservationAt) > FRESHNESS_MS
      ? "Stale observations"
      : "Recent observations";
  }

  return (
    <Card className="flex flex-wrap items-start gap-x-6 gap-y-2 px-4 py-3 text-sm">
      <p className="flex items-center gap-2 font-medium">
        <Clock3 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /> {status}
      </p>
      <dl className="flex flex-wrap gap-x-6 gap-y-2 text-muted-foreground">
        <div>
          <dt>Last recorded across covered routes</dt>
          <dd className="font-medium text-foreground">{lastObservationAt ? formatUtc(lastObservationAt) : "Unavailable"}</dd>
        </div>
        <div>
          <dt>Last successful read</dt>
          <dd className="font-medium text-foreground">{formatUtc(readAt)}</dd>
        </div>
      </dl>
    </Card>
  );
}

function TrafficMonitoringContent() {
  const [filters, setFilters] = useState<TrafficFilters>(DEFAULT_FILTERS);
  const [collectorDisabled, setCollectorDisabled] = useState(false);
  const [sampleRequested, setSampleRequested] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const query = new URLSearchParams(collectorDisabled ? DEFAULT_FILTERS : filters);
  const { data, error, isValidating, mutate } = useSWR<TrafficSnapshot, TrafficReadError>(
    sampleRequested ? null : `/api/admin/monitoring/traffic?${query}`,
    fetchTraffic,
    {
      onSuccess: (snapshot) => setCollectorDisabled(snapshot.state === "disabled"),
      refreshInterval: (snapshot) => snapshot?.state === "disabled" ? 0 : REFRESH_MS,
      refreshWhenHidden: false,
      errorRetryCount: 2,
      shouldRetryOnError: (failure) => failure.status !== 401 && failure.status !== 403,
    },
  );
  const accessLost = error?.status === 401 || error?.status === 403;
  const disabled = collectorDisabled || data?.state === "disabled";
  const liveSnapshot = !accessLost && data?.state === "available" ? data : undefined;
  const showSample = !accessLost && (sampleRequested || disabled);
  const chartData = showSample ? getTrafficSample(filters) : liveSnapshot;
  const loadingCharts = !showSample && (refreshing || (isValidating && !chartData && !error));

  return (
    <div className="min-w-0 space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="dashboard-page-title">Traffic Monitoring</h1>
          <p className="mt-1 text-sm text-muted-foreground">Request load, failures and response times for selected PGSMS routes.</p>
        </div>
        {showSample && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-600/35 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-900 dark:text-amber-200">
            <FlaskConical className="size-3.5" aria-hidden="true" /> Sample data
          </span>
        )}
      </header>

      {showSample && (
        <p role="status" className="rounded-xl border border-amber-600/30 bg-amber-500/10 px-4 py-3 text-sm">
          {disabled ? "Traffic collection is disabled for this deployment. " : ""}
          The charts show fictional traffic from a fixed example period.
        </p>
      )}

      <Card className="flex flex-wrap items-end gap-3 p-3.5 sm:p-4">
        <label className="min-w-0 grow basis-28 space-y-1 text-sm font-medium sm:grow-0">
          <span>Time range</span>
          <select className={selectClassName} value={filters.range}
            onChange={(event) => setFilters({ ...filters, range: event.target.value as TrafficFilters["range"] })}>
            {Object.entries(TRAFFIC_WINDOWS).map(([value, { label }]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <label className="min-w-0 grow basis-40 space-y-1 text-sm font-medium sm:grow-0">
          <span>Route group</span>
          <select className={selectClassName} value={filters.group}
            onChange={(event) => setFilters({ ...filters, group: event.target.value as TrafficFilters["group"] })}>
            <option value="all">All covered routes</option>
            {Object.entries(TRAFFIC_GROUPS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          {!sampleRequested && (
            <Button
              className="h-10"
              variant="outline"
              disabled={isValidating || refreshing}
              onClick={() => startRefresh(async () => { await mutate(); })}
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              {error ? "Retry" : disabled ? "Check collector" : "Refresh"}
            </Button>
          )}
          {!disabled && !accessLost && (liveSnapshot || error || sampleRequested) && (
            <Button className="h-10" variant="ghost" onClick={() => setSampleRequested(!sampleRequested)}>
              {sampleRequested ? <Activity aria-hidden="true" /> : <FlaskConical aria-hidden="true" />}
              {sampleRequested ? "Back to live" : "View sample data"}
            </Button>
          )}
        </div>
      </Card>

      {!accessLost && <TrafficOperationsTools snapshot={showSample ? undefined : liveSnapshot} filters={filters} />}

      {loadingCharts && (
        <LoadingStatus label="Loading traffic data" className="space-y-4">
          <MetricSkeletons />
          <Skeleton className="h-72 rounded-xl" />
        </LoadingStatus>
      )}
      {error && (
        <p role="alert" className="rounded-xl border border-destructive/40 bg-muted px-4 py-3 text-sm">
          {accessLost
            ? "Traffic data requires an active administrator session."
            : liveSnapshot
              ? "Traffic data could not be refreshed. Showing the last successful read."
              : "Traffic data is unavailable. Try refreshing."}
        </p>
      )}
      {!loadingCharts && !showSample && liveSnapshot && (
        <>
          <ObservationStatus snapshot={liveSnapshot} />
          {!liveSnapshot.totals && (
            <Card className="px-4 py-3 text-sm">
              <p className="font-semibold">No traffic observations in this time range</p>
              <p className="mt-1 text-muted-foreground">Try a longer time range or view sample data to explore the charts.</p>
            </Card>
          )}
        </>
      )}

      {chartData && (
        <div hidden={loadingCharts}>
          <TrafficMonitoringCharts key={showSample ? "sample" : "live"} data={chartData} sample={showSample} />
        </div>
      )}

      <details className="rounded-xl border bg-card px-4 py-3 text-sm">
        <summary className="flex cursor-pointer items-center justify-between gap-2 rounded-sm font-medium">
          Measurement coverage
          <ChevronDown className="size-4 text-muted-foreground" aria-hidden="true" />
        </summary>
        <div className="mt-3 space-y-2 text-muted-foreground">
          <p>Live charts use the PostgreSQL collector for selected public application, authentication, dashboard summary, proposal and progress-report responses. The view uses completed UTC minutes and refreshes every minute while visible.</p>
          <p>Page views, cache hits that bypass handlers, direct storage transfers and host timeouts are outside this coverage. Quiet routes and interrupted collection can both produce gaps.</p>
          <p><strong className="font-medium text-foreground">Network congestion and throughput unavailable.</strong>{" "}These require infrastructure measurements of transfer volume, link utilization, queueing or packet loss.</p>
          {disabled && <p>Apply the traffic monitoring migration before setting <code className="break-all">TRAFFIC_MONITORING_ENABLED=true</code> in the deployment environment.</p>}
        </div>
      </details>
    </div>
  );
}

export function TrafficMonitoringPanel() {
  return (
    <SWRConfig value={{ provider: () => new Map() }}>
      <TrafficMonitoringContent />
    </SWRConfig>
  );
}
