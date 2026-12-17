import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { TableCell, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export function LoadingStatus({
  label, children, className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div role="status" aria-label={label} aria-busy="true" className={className}>
      {children}
    </div>
  );
}

export function SkeletonHeading() {
  return (
    <div className="space-y-3">
      <Skeleton className="h-6 w-3/5 max-w-64" />
      <Skeleton className="h-4 w-4/5 max-w-md" />
    </div>
  );
}

export function SkeletonRows({ avatar = false, columns = false }: {
  avatar?: boolean;
  columns?: boolean;
}) {
  return (
    <div className="divide-y">
      {["w-3/5", "w-2/5", "w-1/2"].map((width) => (
        <div key={width} className="flex items-center gap-4 py-4">
          {avatar && <Skeleton className="size-10 shrink-0 rounded-full" />}
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className={cn("h-4", width)} />
            <Skeleton className="h-3 w-5/6" />
          </div>
          {columns && (
            <>
              <Skeleton className="hidden h-4 w-1/6 sm:block" />
              <Skeleton className="hidden h-4 w-1/6 md:block" />
              <Skeleton className="h-8 w-1/5 max-w-24" />
            </>
          )}
        </div>
      ))}
    </div>
  );
}

export function TableLoadingRows({ label, columns }: { label: string; columns: number }) {
  return (
    <>
      {[0, 1, 2].map((row) => (
        <TableRow key={row} aria-hidden={row !== 0 || undefined}>
          {Array.from({ length: columns }, (_, column) => (
            <TableCell key={column} className="h-16">
              {row === 0 && column === 0 && (
                <span role="status" aria-label={label} aria-busy="true" className="sr-only">{label}</span>
              )}
              <Skeleton className={cn("h-4", (row + column) % 2 ? "w-2/3" : "w-5/6")} />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  );
}

export function RecordSkeleton({ columns = false }: { columns?: boolean }) {
  return (
    <div className="min-w-0 rounded-2xl border bg-card p-5 sm:p-6">
      <SkeletonHeading />
      <div className="mt-5 border-t">
        <SkeletonRows columns={columns} />
      </div>
    </div>
  );
}

export function MetricSkeletons({ count = 4 }: { count?: 3 | 4 }) {
  return (
    <div className={cn("grid gap-4", count === 3 ? "sm:grid-cols-3" : "grid-cols-2 xl:grid-cols-4")}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="space-y-4 rounded-2xl border bg-card p-4 sm:p-5">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-8 w-1/3" />
        </div>
      ))}
    </div>
  );
}

export function DashboardSkeletonGrid({ student = false }: { student?: boolean }) {
  return (
    <LoadingStatus label="Loading dashboard overview" className="space-y-8">
      <div className="flex min-h-[19rem] flex-col justify-center gap-7 rounded-2xl border-t border-brand-gold bg-primary px-5 py-6 max-[374px]:min-h-[22.5rem] min-[560px]:max-sm:min-h-[17.25rem] dark:bg-feature sm:px-8 lg:min-h-[14.5rem] lg:flex-row lg:items-center lg:justify-between lg:px-10 xl:px-12">
        <div className="w-full max-w-2xl space-y-4">
          <Skeleton className="h-4 w-2/5 max-w-48 bg-white/20 dark:bg-white/20" />
          <Skeleton className="h-10 w-5/6 bg-white/20 dark:bg-white/20" />
          <Skeleton className="h-8 w-1/2 bg-white/20 dark:bg-white/20" />
        </div>
        <Skeleton className="h-11 w-44 max-w-full shrink-0 rounded-full bg-white/20 dark:bg-white/20" />
      </div>
      <div className={cn("grid items-start gap-6", student
        ? "xl:grid-cols-[minmax(0,1.45fr)_minmax(19rem,0.75fr)]"
        : "xl:grid-cols-[minmax(0,1.3fr)_minmax(20rem,0.7fr)]")}>
        <div className="rounded-2xl border bg-card p-5 sm:p-6">
          <SkeletonHeading />
          <div className="mt-5 border-t"><SkeletonRows avatar /></div>
        </div>
        {student ? (
          <div className="space-y-5 rounded-2xl bg-primary p-5 dark:bg-feature sm:p-6">
            <Skeleton className="h-6 w-3/5 bg-white/20 dark:bg-white/20" />
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="size-5 rounded-full bg-white/20 dark:bg-white/20" />
                <Skeleton className="h-4 w-2/3 bg-white/20 dark:bg-white/20" />
              </div>
            ))}
          </div>
        ) : <RecordSkeleton />}
      </div>
      {student && <RecordSkeleton />}
      <div className="space-y-3">
        <SkeletonHeading />
        <MetricSkeletons />
      </div>
    </LoadingStatus>
  );
}
