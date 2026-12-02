"use client";

import Link from "next/link";
import { useState } from "react";
import { Activity, ArrowUpRight, ChevronDown, Download, Wrench } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { OperationsSnapshot } from "@/lib/monitoring/operations-contract";
import type { TrafficFilters, TrafficSnapshot } from "@/lib/monitoring/traffic-contract";
import { buildTrafficExport } from "@/lib/monitoring/traffic-export";
import { cn } from "@/lib/utils";

const utc = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

const collectorLabel: Record<OperationsSnapshot["collector"], string> = {
  disabled: "Disabled",
  "storage-ready": "Enabled · storage found",
  "storage-missing": "Enabled · storage missing",
};

const maintenanceLabel: Record<NonNullable<OperationsSnapshot["maintenance"]>["status"], string> = {
  RUNNING: "Recorded as running",
  COMPLETED: "Completed",
  FAILED: "Failed",
};

function formatUtc(value: string) {
  return `${utc.format(new Date(value))} UTC`;
}

function OperationsResult({ snapshot }: { snapshot: OperationsSnapshot }) {
  const { maintenance, notificationRecovery } = snapshot;
  return (
    <div className="space-y-2" role="status">
      <p className="text-xs text-muted-foreground">Checked {formatUtc(snapshot.checkedAt)}</p>
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border bg-muted/35 p-3">
          <dt className="text-xs text-muted-foreground">PostgreSQL</dt>
          <dd className="mt-1 font-medium">Responded · {snapshot.databaseQueryMs} ms</dd>
        </div>
        <div className="rounded-lg border bg-muted/35 p-3">
          <dt className="text-xs text-muted-foreground">Traffic collector</dt>
          <dd className="mt-1 font-medium">{collectorLabel[snapshot.collector]}</dd>
        </div>
        <div className="rounded-lg border bg-muted/35 p-3">
          <dt className="text-xs text-muted-foreground">Latest daily maintenance</dt>
          <dd className="mt-1 font-medium">{maintenance ? maintenanceLabel[maintenance.status] : "No runs recorded"}</dd>
          {maintenance && (
            <dd className="mt-1 text-xs text-muted-foreground">
              {maintenance.finishedAt ? "Ended" : "Started"} {formatUtc(maintenance.finishedAt ?? maintenance.startedAt)}
            </dd>
          )}
        </div>
        <div className="rounded-lg border bg-muted/35 p-3">
          <dt className="text-xs text-muted-foreground">Notification recovery</dt>
          <dd className="mt-1 flex flex-wrap gap-x-3 gap-y-1 font-medium">
            <Link className="underline underline-offset-2" href="/dashboard/admin/outbox?status=FAILED" prefetch={false}>
              {notificationRecovery.failed} failed
            </Link>
            <Link className="underline underline-offset-2" href="/dashboard/admin/outbox?status=DEAD_LETTER" prefetch={false}>
              {notificationRecovery.deadLetter} dead-letter
            </Link>
          </dd>
        </div>
      </dl>
    </div>
  );
}

export function TrafficOperationsTools({
  snapshot,
  filters,
}: {
  snapshot: Extract<TrafficSnapshot, { state: "available" }> | undefined;
  filters: TrafficFilters;
}) {
  const [result, setResult] = useState<OperationsSnapshot>();
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string>();

  async function checkSystem() {
    setChecking(true);
    setError(undefined);
    try {
      const response = await fetch("/api/admin/monitoring/operations", {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (response.status === 401 || response.status === 403) {
        setResult(undefined);
        setError("An active administrator session is required.");
        return;
      }
      if (!response.ok) throw new Error("System check failed.");
      setResult(await response.json());
    } catch {
      setResult(undefined);
      setError("The system check could not be completed. Try again.");
    } finally {
      setChecking(false);
    }
  }

  function exportTraffic() {
    if (!snapshot?.totals) return;
    const { csv, filename } = buildTrafficExport(snapshot, filters);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  return (
    <details className="group min-w-0 rounded-xl border bg-card">
      <summary className="flex cursor-pointer items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold">
        <Wrench className="size-4 shrink-0 text-primary" aria-hidden="true" />
        Operations tools
        <ChevronDown className="ml-auto size-4 text-muted-foreground group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="space-y-4 border-t px-4 py-4 text-sm">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => void checkSystem()} disabled={checking}>
            <Activity className={cn("size-4", checking && "motion-safe:animate-pulse")} aria-hidden="true" />
            {checking ? "Checking system…" : "Run system check"}
          </Button>
          <Button type="button" variant="outline" onClick={exportTraffic} disabled={!snapshot?.totals}>
            <Download className="size-4" aria-hidden="true" /> Export live CSV
          </Button>
          <Button asChild variant="ghost">
            <Link href="/dashboard/admin/outbox" prefetch={false}>
              Notification Recovery <ArrowUpRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
          <Button asChild variant="ghost">
            <Link href="/dashboard/admin/notification-log" prefetch={false}>
              Notification Log <ArrowUpRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
        {!snapshot?.totals && (
          <p className="text-xs text-muted-foreground">Load live observations to export the selected traffic range.</p>
        )}
        {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-muted px-3 py-2">{error}</p>}
        {result && <OperationsResult snapshot={result} />}
      </div>
    </details>
  );
}
