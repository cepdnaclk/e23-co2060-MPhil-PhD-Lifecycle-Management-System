import { cn } from "@/lib/utils"

function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      data-slot="skeleton"
      className={cn("motion-safe:animate-pulse rounded-md bg-border dark:bg-placeholder-surface", className)}
      {...props}
    />
  )
}

export { Skeleton }
