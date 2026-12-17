import { LoadingStatus, RecordSkeleton, SkeletonHeading } from "@/components/dashboard/dashboard-skeletons";
import { Skeleton } from "@/components/ui/skeleton";
import styles from "./planner.module.css";

export function CalendarSkeleton({ days }: { days?: number }) {
  const count = days ?? 35;
  return (
    <LoadingStatus label="Loading calendar" className={`${styles.workspace} space-y-4`}>
      {days === undefined && <SkeletonHeading />}
      {count > 0 ? (
        <div className={styles.layout} data-week={count === 7}>
          <div className={styles.grid}>
            {Array.from({ length: 7 }, (_, i) => (
              <div key={i} className={styles.weekday}>
                <Skeleton className="mx-auto h-4 w-1/2 max-w-10" />
              </div>
            ))}
            {Array.from({ length: count }, (_, i) => (
              <div key={i} className={styles.cell}>
                <Skeleton className="m-1 size-5 max-w-full rounded-full" />
              </div>
            ))}
          </div>
          <RecordSkeleton />
        </div>
      ) : <RecordSkeleton />}
    </LoadingStatus>
  );
}
