"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Activity, Ban, Clock3, Gauge, TriangleAlert } from "lucide-react";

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
  MINIMUM_LATENCY_SAMPLES,
  MINUTE_MS,
  type TrafficCounts,
  type TrafficSnapshot,
} from "@/lib/monitoring/traffic-contract";
import { cn } from "@/lib/utils";

const integer = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
const rate = new Intl.NumberFormat("en", { maximumSignificantDigits: 3 });
const percentage = new Intl.NumberFormat("en", { style: "percent", maximumSignificantDigits: 3 });
const utcDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const utcTime = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC",
});

const METRICS = [
  { key: "requests", label: "Requests", icon: Activity, color: "bg-primary" },
  { key: "errorRate", label: "5xx rate", icon: TriangleAlert, color: "bg-red-700 dark:bg-red-400" },
  { key: "p95", label: "p95 duration", icon: Gauge, color: "bg-teal-700 dark:bg-teal-400" },
  { key: "rateLimited", label: "HTTP 429", icon: Ban, color: "bg-amber-700 dark:bg-amber-400" },
] as const;

type Metric = (typeof METRICS)[number]["key"];
type TrafficChartData = Pick<
  Extract<TrafficSnapshot, { state: "available" }>,
  "intervalMinutes" | "totals" | "series"
>;

function getValue(counts: TrafficCounts | null, metric: Metric) {
  return metric === "p95" ? counts?.p95?.limitMs ?? null : counts?.[metric] ?? null;
}

function formatValue(value: number, metric: Metric) {
  if (metric === "errorRate") return percentage.format(value);
  if (metric === "p95") return `${integer.format(value)} ms`;
  return integer.format(value);
}

function formatCounts(counts: TrafficCounts | null, metric: Metric) {
  const value = getValue(counts, metric);
  if (value === null) return "—";
  const formatted = formatValue(value, metric);
  if (metric === "p95") return `${counts?.p95?.overflow ? ">" : "≤"} ${formatted}`;
  return formatted;
}

function intervalLabel(start: string, minutes: number) {
  const from = new Date(start);
  const to = new Date(from.getTime() + minutes * MINUTE_MS);
  const sameDate = utcDate.format(from) === utcDate.format(to);
  return `${utcDate.format(from)}, ${utcTime.format(from)}–${sameDate ? "" : `${utcDate.format(to)}, `}${utcTime.format(to)} UTC`;
}

function summaryDetail(counts: TrafficCounts | null, metric: Metric) {
  if (!counts) return "No observations";
  switch (metric) {
    case "requests": return `${rate.format(counts.requestsPerMinute)} recorded per minute`;
    case "errorRate": return `${integer.format(counts.serverErrors)} server errors`;
    case "p95": return counts.p95 ? "Estimated from duration buckets" : `Requires ${MINIMUM_LATENCY_SAMPLES} responses`;
    case "rateLimited": return "Rate-limited responses";
  }
}

export function TrafficMonitoringCharts({ data, sample }: { data: TrafficChartData; sample: boolean }) {
  const [metric, setMetric] = useState<Metric>("requests");
  const [chosenStart, setChosenStart] = useState<string>();
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const id = useId();
  const { series, totals, intervalMinutes } = data;
  const selectedMetric = METRICS.find(({ key }) => key === metric) ?? METRICS[0];
  const chosenIndex = series.findIndex(({ start }) => start === chosenStart);
  const selectedIndex = chosenIndex >= 0 ? chosenIndex : Math.max(0, series.findLastIndex(({ counts }) => counts !== null));
  const selected = series[selectedIndex];
  const values = series.map(({ counts }) => getValue(counts, metric));
  const maximum = Math.max(0, ...values.map((value) => value ?? 0));
  const step = metric === "errorRate"
    ? Math.min(0.25, maximum > 0 ? maximum / 4 : 0.0025)
    : Math.max(metric === "p95" ? 25 : 1, Math.ceil(maximum / 4));
  const ceiling = step * 4;

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const destinations: Record<string, number> = {
      ArrowLeft: Math.max(0, index - 1),
      ArrowRight: Math.min(series.length - 1, index + 1),
      Home: 0,
      End: series.length - 1,
    };
    const nextIndex = destinations[event.key];
    if (!Object.hasOwn(destinations, event.key) || !series[nextIndex]) return;
    event.preventDefault();
    setChosenStart(series[nextIndex].start);
    buttons.current[nextIndex]?.focus();
  }

  return (
    <div className="min-w-0 space-y-4">
      <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4 xl:gap-4" aria-label="Choose a traffic metric" role="group">
        {METRICS.map(({ key, label, icon: Icon, color }) => {
          const points = series.map(({ counts }) => getValue(counts, key));
          const peak = Math.max(0, ...points.map((point) => point ?? 0));
          return (
            <button
              key={key}
              type="button"
              aria-label={`Chart ${label}`}
              aria-pressed={metric === key}
              onClick={() => setMetric(key)}
              className={cn(
                "min-w-0 rounded-xl border bg-card p-3 text-left transition-colors hover:border-primary/45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:p-4",
                metric === key && "border-primary/60 bg-primary/[0.045] ring-1 ring-primary/20",
              )}
            >
              <span className="flex items-center gap-2 text-sm font-medium">
                <span className={cn("size-1.5 shrink-0 rounded-full", color)} aria-hidden="true" />
                <span>{label}</span>
                <Icon className="ml-auto hidden size-4 shrink-0 text-muted-foreground min-[380px]:block" aria-hidden="true" />
              </span>
              <span className="mt-2 block text-lg font-semibold tabular-nums sm:text-2xl">{formatCounts(totals, key)}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{summaryDetail(totals, key)}</span>
              <span className="mt-3 flex h-5 items-end gap-0.5 border-b border-border" aria-hidden="true">
                {points.map((point, index) => (
                  <span key={series[index].start} className="flex h-full min-w-0 flex-1 items-end">
                    {point !== null && (
                      <span className={cn("min-h-px w-full rounded-t-sm opacity-60", color)}
                        style={{ height: `${peak ? (point / peak) * 100 : 0}%` }} />
                    )}
                  </span>
                ))}
              </span>
            </button>
          );
        })}
      </div>

      <Card className="grid min-w-0 overflow-hidden lg:grid-cols-[minmax(0,1fr)_minmax(13rem,0.32fr)]">
        <figure className="min-w-0 p-3.5 sm:p-5 xl:p-6" aria-labelledby={`${id}-heading`}>
          <figcaption className="mb-5 space-y-1">
            <h2 id={`${id}-heading`} className="text-lg font-semibold">Traffic trends</h2>
            <p className="text-sm text-muted-foreground">
              {selectedMetric.label} per {intervalMinutes}-minute interval · UTC
            </p>
          </figcaption>

          <div className="flex gap-2 sm:gap-3">
            <div className="flex h-44 shrink-0 flex-col justify-between text-right text-[0.65rem] tabular-nums text-muted-foreground sm:h-64 sm:text-xs" aria-hidden="true">
              {[4, 3, 2, 1, 0].map((unit) => <span key={unit}>{formatValue(step * unit, metric)}</span>)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="relative h-44 sm:h-64">
                <div className="pointer-events-none absolute inset-0 grid grid-rows-4 border-t border-border" aria-hidden="true">
                  {[0, 1, 2, 3].map((row) => <span key={row} className="border-b border-border" />)}
                </div>
                <div className="relative flex h-full gap-px sm:gap-1" role="group" aria-label={`${selectedMetric.label} by interval`}>
                  {series.map(({ start, counts }, index) => {
                    const value = values[index];
                    const active = index === selectedIndex;
                    const label = `${intervalLabel(start, intervalMinutes)} · ${value === null ? "Unavailable" : formatCounts(counts, metric)}`;
                    return (
                      <button key={start} ref={(node) => { buttons.current[index] = node; }}
                        type="button" aria-label={label} aria-pressed={active} tabIndex={active ? 0 : -1}
                        title={label} onClick={() => setChosenStart(start)} onKeyDown={(event) => moveFocus(event, index)}
                        className={cn(
                          "group flex min-w-0 flex-1 items-end justify-center rounded-sm hover:bg-muted focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                          active && "bg-muted",
                        )}
                      >
                        {value === null
                          ? <span aria-hidden="true" className="mb-1 w-2/3 border-b border-dashed border-muted-foreground/70" />
                          : <span aria-hidden="true" className={cn("min-h-[2px] w-4/5 max-w-12 rounded-t-sm opacity-60 group-hover:opacity-100", selectedMetric.color, active && "opacity-100")}
                              style={{ height: `${(value / ceiling) * 100}%` }} />}
                      </button>
                    );
                  })}
                </div>
              </div>
              {series.length > 0 && (
                <div className="mt-2 flex justify-between text-[0.68rem] tabular-nums text-muted-foreground sm:text-xs" aria-hidden="true">
                  <span>{utcTime.format(new Date(series[0].start))}</span>
                  <span className="hidden sm:inline">{utcTime.format(new Date(series[Math.floor(series.length / 2)].start))}</span>
                  <span>{utcTime.format(new Date(series[series.length - 1].start))}</span>
                </div>
              )}
            </div>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Select a bar for details. Dashes mark unavailable values.</p>
        </figure>

        <div className="min-w-0 border-t bg-muted/45 p-4 sm:p-5 lg:border-l lg:border-t-0">
          <h3 className="flex items-center gap-2 font-semibold">
            <Clock3 className="size-4 shrink-0" aria-hidden="true" /> Selected interval
          </h3>
          {selected && (
            <div className="mt-2 space-y-3" aria-live="polite">
              <p className="text-sm text-muted-foreground">{intervalLabel(selected.start, intervalMinutes)}</p>
              {selected.counts ? (
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 lg:grid-cols-1">
                  {METRICS.map(({ key, label }) => (
                    <div key={key} className="border-t border-border pt-2">
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd className="font-semibold tabular-nums">{formatCounts(selected.counts, key)}</dd>
                    </div>
                  ))}
                </dl>
              ) : <p className="text-sm">This interval has no recorded responses.</p>}
            </div>
          )}
        </div>
      </Card>

      <details className="min-w-0 rounded-xl border bg-card px-4 py-3">
        <summary className="cursor-pointer rounded-sm text-sm font-medium">View interval data</summary>
        <Table aria-label="Traffic by interval" className="mt-2 min-w-[35rem] tabular-nums">
          <TableCaption>{sample ? "Fictional sample responses by interval." : "Recorded responses by interval."} All times are UTC.</TableCaption>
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
                <TableHead scope="row">{utcDate.format(new Date(start))}, {utcTime.format(new Date(start))} UTC</TableHead>
                {counts ? (
                  <>
                    <TableCell>{formatCounts(counts, "requests")}</TableCell>
                    <TableCell>{integer.format(counts.serverErrors)}</TableCell>
                    <TableCell>{formatCounts(counts, "errorRate")}</TableCell>
                    <TableCell>{formatCounts(counts, "rateLimited")}</TableCell>
                    <TableCell>{formatCounts(counts, "p95")}</TableCell>
                  </>
                ) : <TableCell colSpan={5}>No observations</TableCell>}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </details>
    </div>
  );
}
