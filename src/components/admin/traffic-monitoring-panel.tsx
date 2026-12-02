"use client";

import { useState } from "react";
import { Activity, Clock3, Gauge, RefreshCw, TriangleAlert } from "lucide-react";
import useSWR, { SWRConfig } from "swr";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  FRESHNESS_MS,
  MINIMUM_LATENCY_SAMPLES,
  TRAFFIC_GROUPS,
  TRAFFIC_WINDOWS,
  type TrafficCounts,
  type TrafficFilters,
  type TrafficLatency,
  type TrafficSnapshot,
} from "@/lib/monitoring/traffic-contract";
import { cn } from "@/lib/utils";

const REFRESH_MS = 60_000;
const integer = new Intl.NumberFormat();
const rate = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 3 });
const percentage = new Intl.NumberFormat(undefined, {
  style: "percent",
  maximumSignificantDigits: 3,
});
const utcDateTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "UTC",
});
const utcTime = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

const METRICS = [
  { key: "requests", label: "Requests", icon: Activity, color: "bg-primary" },
  { key: "errorRate", label: "5xx rate", icon: TriangleAlert, color: "bg-destructive" },
  { key: "p95", label: "p95 duration", icon: Gauge, color: "bg-primary/65" },
] as const;

const selectClassName =
  "block h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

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

function formatLatency(latency: TrafficLatency) {
  return `${latency.overflow ? ">" : "≤"} ${integer.format(latency.limitMs)} ms`;
}

function formatUtc(iso: string) {
  return `${utcDateTime.format(new Date(iso))} UTC`;
}

function TrafficSummary({ totals }: { totals: TrafficCounts }) {
  const cards = [
    {
      ...METRICS[0],
      value: integer.format(totals.requests),
      detail: `${rate.format(totals.requestsPerMinute)} recorded per minute`,
    },
    {
      ...METRICS[1],
      value: totals.errorRate === null ? "Unavailable" : percentage.format(totals.errorRate),
      detail: `${integer.format(totals.serverErrors)} 5xx · ${integer.format(totals.rateLimited)} HTTP 429`,
    },
    {
      ...METRICS[2],
      value: totals.p95 ? formatLatency(totals.p95) : "Insufficient samples",
      detail: totals.p95
        ? "Estimated from server duration buckets"
        : `Requires ${MINIMUM_LATENCY_SAMPLES} recorded responses`,
    },
  ];

  return (
    <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {cards.map(({ label, icon: Icon, value, detail }) => (
        <Card key={label} className="min-w-0 space-y-2 p-4 sm:p-5">
          <dt className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" /> {label}
          </dt>
          <dd className="text-xl font-semibold tabular-nums sm:text-2xl">{value}</dd>
          <dd className="text-sm text-muted-foreground">{detail}</dd>
        </Card>
      ))}
    </dl>
  );
}

type AvailableSnapshot = Extract<TrafficSnapshot, { state: "available" }>;

function TrafficTrends({ snapshot }: { snapshot: AvailableSnapshot }) {
  const { series, intervalMinutes } = snapshot;

  return (
    <Card className="min-w-0 space-y-4 p-4 sm:p-5">
      <div>
        <h2 className="text-lg font-semibold">Traffic trends</h2>
        <p className="text-sm text-muted-foreground">
          {intervalMinutes}-minute intervals in UTC. Each chart uses its own scale. Gaps indicate unavailable measurements.
        </p>
      </div>
      <div className="grid gap-3 lg:grid-cols-3" aria-hidden="true">
        {METRICS.map(({ key, label, color }) => {
          const values = series.map(({ counts }) => {
            const value = counts?.[key];
            return typeof value === "object" && value !== null ? value.limitMs : value ?? null;
          });
          const peak = Math.max(0, ...values.map((value) => value ?? 0));
          const scale = key === "errorRate"
            ? percentage.format(peak)
            : `${integer.format(peak)}${key === "p95" ? " ms" : ""}`;

          return (
            <div key={key} className="min-w-0 rounded-lg border p-3">
              <div className="flex justify-between gap-2 text-sm">
                <p className="font-medium">{label}</p>
                {peak > 0 && <span className="tabular-nums text-muted-foreground">{scale}</span>}
              </div>
              <div className="mt-3 flex h-20 items-end gap-0.5 border-b border-border sm:gap-1">
                {values.map((value, index) => (
                  <div key={series[index].start} className="flex h-full min-w-0 flex-1 items-end">
                    {value !== null && (
                      <div
                        className={cn("min-h-0.5 w-full rounded-t-sm", color)}
                        style={{ height: `${peak ? (value / peak) * 100 : 0}%` }}
                      />
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-2 flex justify-between text-xs tabular-nums text-muted-foreground">
                <span>{utcTime.format(new Date(series[0].start))}</span>
                <span>{utcTime.format(new Date(series[series.length - 1].start))}</span>
              </div>
            </div>
          );
        })}
      </div>
      <details className="min-w-0 rounded-lg border px-3 py-2">
        <summary className="cursor-pointer rounded-sm text-sm font-medium">View interval data</summary>
        <Table aria-label="Traffic by interval" className="mt-2 min-w-[35rem] tabular-nums">
          <TableCaption>Recorded responses by interval. All times are UTC.</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Interval start</TableHead>
              <TableHead scope="col">Requests</TableHead>
              <TableHead scope="col">5xx count</TableHead>
              <TableHead scope="col">5xx rate</TableHead>
              <TableHead scope="col">HTTP 429</TableHead>
              <TableHead scope="col">p95 duration</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {series.map(({ start, counts }) => (
              <TableRow key={start}>
                <TableHead scope="row">{formatUtc(start)}</TableHead>
                {counts ? (
                  <>
                    <TableCell>{integer.format(counts.requests)}</TableCell>
                    <TableCell>{integer.format(counts.serverErrors)}</TableCell>
                    <TableCell>{counts.errorRate === null ? "Unavailable" : percentage.format(counts.errorRate)}</TableCell>
                    <TableCell>{integer.format(counts.rateLimited)}</TableCell>
                    <TableCell>{counts.p95 ? formatLatency(counts.p95) : "Insufficient samples"}</TableCell>
                  </>
                ) : (
                  <TableCell colSpan={5}>No observations</TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </details>
    </Card>
  );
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
    <Card className="flex flex-wrap items-start gap-x-6 gap-y-2 p-4 text-sm sm:p-5">
      <p className="flex items-center gap-2 font-semibold">
        <Clock3 className="h-4 w-4 shrink-0" aria-hidden="true" /> {status}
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
  const [filters, setFilters] = useState<TrafficFilters>({ range: "1h", group: "all" });
  const query = new URLSearchParams(filters);
  const { data, error, isValidating, mutate } = useSWR<TrafficSnapshot, TrafficReadError>(
    `/api/admin/monitoring/traffic?${query}`,
    fetchTraffic,
    {
      refreshInterval: REFRESH_MS,
      refreshWhenHidden: false,
      errorRetryCount: 2,
      shouldRetryOnError: (failure) => failure.status !== 401 && failure.status !== 403,
    },
  );
  const accessLost = error?.status === 401 || error?.status === 403;
  const snapshot = accessLost ? undefined : data;

  return (
    <div className="min-w-0 space-y-4">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Traffic Monitoring</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Request load, failures and response times for selected PGSMS routes.
        </p>
      </header>
      <Card className="flex flex-wrap items-end gap-3 p-4 sm:p-5">
        <label className="min-w-0 grow space-y-1 text-sm font-medium sm:grow-0">
          <span>Time range</span>
          <select className={selectClassName} value={filters.range}
            onChange={(event) => setFilters({ ...filters, range: event.target.value as TrafficFilters["range"] })}>
            {Object.entries(TRAFFIC_WINDOWS).map(([value, { label }]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <label className="min-w-0 grow space-y-1 text-sm font-medium sm:grow-0">
          <span>Route group</span>
          <select className={selectClassName} value={filters.group}
            onChange={(event) => setFilters({ ...filters, group: event.target.value as TrafficFilters["group"] })}>
            <option value="all">All covered routes</option>
            {Object.entries(TRAFFIC_GROUPS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <Button className="h-10" variant="outline" disabled={isValidating} onClick={() => void mutate()}>
          <RefreshCw className={cn("h-4 w-4", isValidating && "motion-safe:animate-spin")} aria-hidden="true" />
          {error ? "Retry" : "Refresh"}
        </Button>
      </Card>
      {isValidating && !snapshot && !error && <p role="status">Loading traffic data…</p>}
      {error && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-muted p-4 text-sm">
          {accessLost
            ? "Traffic data requires an active administrator session."
            : snapshot
              ? "Traffic data could not be refreshed. Showing the last successful read."
              : "Traffic data is unavailable. Try refreshing."}
        </p>
      )}
      {snapshot?.state === "disabled" && (
        <p role="status" className="rounded-lg border bg-muted p-4 text-sm">
          Traffic collection is disabled for this deployment.
        </p>
      )}
      {snapshot?.state === "available" && (
        <>
          <ObservationStatus snapshot={snapshot} />
          {snapshot.totals ? (
            <>
              <TrafficSummary totals={snapshot.totals} />
              <TrafficTrends snapshot={snapshot} />
            </>
          ) : (
            <Card className="p-4 text-sm sm:p-5">
              <p className="font-semibold">No traffic observations in this time range</p>
              <p className="mt-1 text-muted-foreground">Try a longer time range. Collection depends on route activity and successful writes.</p>
            </Card>
          )}
        </>
      )}
      <Card className="space-y-2 p-4 text-sm sm:p-5">
        <h2 className="text-lg font-semibold">Measurement coverage</h2>
        <p className="text-muted-foreground">
          Source is the PostgreSQL collector for selected public application, authentication, dashboard summary, proposal and progress-report responses. The view uses completed UTC minutes and refreshes every minute while visible.
        </p>
        <p className="text-muted-foreground">
          Page views, cache hits that bypass handlers, direct storage transfers and host timeouts are outside this coverage. Quiet routes and interrupted collection can both produce gaps.
        </p>
        <p className="text-muted-foreground">
          <strong className="font-medium text-foreground">Network congestion and throughput unavailable.</strong>{" "}
          These require authorized infrastructure measurements of transfer volume, link utilization, queueing or packet loss.
        </p>
      </Card>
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
