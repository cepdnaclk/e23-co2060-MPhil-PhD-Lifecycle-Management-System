import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  CircleDot,
  Info,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { getWorkspaceGreeting } from "@/lib/dashboard/workspace-greeting";
import type {
  DashboardAttentionItem,
  DashboardJourney,
  DashboardKpiCard,
  DashboardQuickAction,
  DashboardStatusTone,
  DashboardSummary,
} from "@/types/dashboard";
import { DashboardEmptyState } from "./dashboard-empty-state";
import styles from "./dashboard-summary-panel.module.css";

const toneClasses: Record<
  DashboardStatusTone,
  { icon: string; surface: string; text: string; dot: string }
> = {
  success: {
    icon: "text-emerald-700 dark:text-success",
    surface: "bg-emerald-50 dark:bg-success-surface",
    text: "text-emerald-900 dark:text-success",
    dot: "bg-emerald-600 dark:bg-success",
  },
  warning: {
    icon: "text-amber-800 dark:text-warning",
    surface: "bg-amber-50 dark:bg-warning-surface",
    text: "text-amber-950 dark:text-warning",
    dot: "bg-amber-600 dark:bg-warning",
  },
  danger: {
    icon: "text-red-700 dark:text-destructive-foreground",
    surface: "bg-red-50 dark:bg-destructive",
    text: "text-red-900 dark:text-destructive-foreground",
    dot: "bg-red-600 dark:bg-destructive-foreground",
  },
  info: {
    icon: "text-primary",
    surface: "bg-accent/65 dark:bg-accent",
    text: "text-accent-foreground",
    dot: "bg-primary",
  },
  neutral: {
    icon: "text-muted-foreground",
    surface: "bg-muted",
    text: "text-foreground/75",
    dot: "bg-muted-foreground",
  },
};

export function getStatusIcon(tone: DashboardStatusTone) {
  const className = cn("h-4 w-4", toneClasses[tone].icon);

  switch (tone) {
    case "success":
      return <CheckCircle2 className={className} />;
    case "warning":
    case "danger":
      return <AlertTriangle className={className} />;
    case "info":
      return <Info className={className} />;
    case "neutral":
    default:
      return <Activity className={className} />;
  }
}

function AttentionItemLink({ item }: { item: DashboardAttentionItem }) {
  const tone = toneClasses[item.tone];

  return (
    <Link
      href={item.href}
      className="group grid min-h-24 grid-cols-[auto_1fr_auto] items-center gap-4 border-t px-5 py-4 outline-none transition-colors first:border-t-0 hover:bg-accent/35 focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-6 dark:hover:bg-muted"
    >
      <span
        className={cn(
          "flex h-10 min-w-10 items-center justify-center rounded-xl px-2.5 text-base font-semibold",
          tone.surface,
          tone.text,
        )}
        aria-label={`${item.value} items`}
      >
        {item.value}
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-2 font-semibold tracking-[-0.01em] text-foreground">
          <span className={cn("h-2 w-2 shrink-0 rounded-full", tone.dot)} />
          {item.title}
        </span>
        <span className="mt-1 block max-w-[62ch] text-sm leading-5 text-muted-foreground">
          {item.description}
        </span>
      </span>
      <ArrowRight
        className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-primary"
        aria-hidden="true"
      />
    </Link>
  );
}

function AttentionPanel({
  items,
  isAdmin = false,
}: {
  items: DashboardAttentionItem[];
  isAdmin?: boolean;
}) {
  const emptyTitle = "No urgent work recorded";
  const emptyDescription = "Your overview will highlight new work here when it needs attention.";

  return (
    <section
      aria-labelledby="dashboard-attention"
      className="overflow-hidden rounded-2xl border bg-card"
    >
      <div className="flex items-start justify-between gap-4 px-5 py-5 sm:px-6">
        <div>
          <h2
            id="dashboard-attention"
            className="text-xl font-semibold tracking-[-0.02em]"
          >
            Needs your attention
          </h2>
          <p className="mt-1 text-sm leading-5 text-muted-foreground">
            Work is ordered with the most urgent items first.
          </p>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded-full bg-accent px-2.5 py-1 text-xs font-semibold text-accent-foreground">
          {items.length} {items.length === 1 ? "area" : "areas"}
        </span>
      </div>

      {items.length > 0 ? (
        <div className="border-t">
          {items.map((item) => (
            <AttentionItemLink key={item.id} item={item} />
          ))}
        </div>
      ) : isAdmin ? (
        <div className="flex items-center gap-4 border-t bg-emerald-50/70 px-5 py-6 sm:px-6 dark:bg-success-surface">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-800 dark:bg-success-highlight dark:text-success">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="font-semibold text-emerald-950 dark:text-success">{emptyTitle}</p>
            <p className="mt-1 text-sm text-emerald-900/75 dark:text-success">
              {emptyDescription}
            </p>
          </div>
        </div>
      ) : (
        <DashboardEmptyState
          artwork="overview"
          title={emptyTitle}
          description={emptyDescription}
          className="border-t"
        />
      )}
    </section>
  );
}

function JourneyPanel({ journey }: { journey: DashboardJourney }) {
  return (
    <section
      aria-labelledby="dashboard-journey"
      className="rounded-2xl bg-primary p-5 text-primary-foreground dark:bg-feature dark:text-feature-foreground sm:p-6"
    >
      <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:gap-4">
        <div>
          <h2
            id="dashboard-journey"
            className="text-xl font-semibold tracking-[-0.02em]"
          >
            {journey.title}
          </h2>
          <p className="mt-1 text-sm leading-5 text-primary-foreground/75 dark:text-feature-muted">
            {journey.description}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-[#f2b705] px-2.5 py-1 text-xs font-semibold text-[#2a1800] dark:bg-brand-gold dark:text-brand-gold-ink">
          {journey.currentStage}
        </span>
      </div>

      <ol className="mt-6 space-y-1" aria-label="Programme stages">
        {journey.steps.map((step, index) => (
          <li key={step.id} className="grid grid-cols-[1.5rem_1fr] gap-3">
            <span className="relative flex justify-center" aria-hidden="true">
              {index < journey.steps.length - 1 ? (
                <span
                  className={cn(
                    "absolute bottom-[-0.35rem] top-5 w-px",
                    step.state === "complete"
                      ? "bg-[#f2b705] dark:bg-brand-gold"
                      : "bg-primary-foreground/20 dark:bg-feature-track",
                  )}
                />
              ) : null}
              {step.state === "complete" ? (
                <span className="relative z-10 flex h-5 w-5 items-center justify-center rounded-full bg-[#f2b705] text-[#2a1800] dark:bg-brand-gold dark:text-brand-gold-ink">
                  <Check className="h-3 w-3" />
                </span>
              ) : step.state === "current" ? (
                <CircleDot className="relative z-10 h-5 w-5 fill-primary text-[#f2b705] dark:fill-feature dark:text-brand-gold" />
              ) : (
                <Circle className="relative z-10 h-5 w-5 fill-primary text-primary-foreground/35 dark:fill-feature dark:text-feature-track" />
              )}
            </span>
            <span
              className={cn(
                "pb-4 text-sm",
                step.state === "current"
                  ? "font-semibold text-primary-foreground dark:text-feature-foreground"
                  : step.state === "complete"
                    ? "text-primary-foreground/85 dark:text-feature-foreground"
                    : "text-primary-foreground/55 dark:text-feature-muted",
              )}
            >
              {step.label}
              {step.state === "current" ? (
                <span className="ml-2 text-xs font-medium text-[#f2b705] dark:text-brand-gold">Current</span>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function DashboardKpi({ card }: { card: DashboardKpiCard }) {
  const tone = toneClasses[card.statusTone];

  return (
    <article className="min-w-0 bg-card px-5 py-5 dark:outline dark:outline-1 dark:outline-border sm:px-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium leading-5 text-muted-foreground">
          {card.title}
        </p>
        <span className={cn("h-2 w-2 shrink-0 rounded-full", tone.dot)} />
      </div>
      <p className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-foreground">
        {card.value}
      </p>
      <div className="mt-3 flex items-center gap-2">
        {getStatusIcon(card.statusTone)}
        <span className={cn("text-xs font-semibold", tone.text)}>
          {card.statusLabel}
        </span>
      </div>
      <p className="mt-2 max-w-[34ch] text-sm leading-5 text-muted-foreground">
        {card.description}
      </p>
    </article>
  );
}

function QuickActionLink({ action }: { action: DashboardQuickAction }) {
  return (
    <Link
      href={action.href}
      className="group flex items-center justify-between gap-5 border-t px-5 py-4 outline-none transition-colors first:border-t-0 hover:bg-accent/35 focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-6 dark:hover:bg-muted"
    >
      <span className="min-w-0">
        <span className="block font-semibold tracking-[-0.01em] text-foreground">
          {action.label}
        </span>
        <span className="mt-1 block text-sm leading-5 text-muted-foreground">
          {action.description}
        </span>
      </span>
      <ArrowRight
        className="h-4 w-4 shrink-0 text-primary"
        aria-hidden="true"
      />
    </Link>
  );
}

function ContinueWorkPanel({ actions }: { actions: DashboardQuickAction[] }) {
  if (actions.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="dashboard-continue-work"
      className="overflow-hidden rounded-2xl border bg-card"
    >
      <div className="px-5 py-5 sm:px-6">
        <h2
          id="dashboard-continue-work"
          className="text-xl font-semibold tracking-[-0.02em]"
        >
          Continue your work
        </h2>
        <p className="mt-1 text-sm leading-5 text-muted-foreground">
          Shortcuts for the work you are most likely to continue next.
        </p>
      </div>
      <div className="border-t">
        {actions.map((action) => (
          <QuickActionLink key={action.id} action={action} />
        ))}
      </div>
    </section>
  );
}

function EmptyOverview({ roleLabel }: { roleLabel: string }) {
  return (
    <div
      data-testid="dashboard-empty-state"
      className="grid min-h-80 place-items-center rounded-2xl border border-dashed bg-card"
    >
      <DashboardEmptyState
        artwork="overview"
        title="Nothing to show yet"
        titleAs="h2"
        description={`This ${roleLabel} dashboard will populate when workflow data is available.`}
      />
    </div>
  );
}

export function DashboardSkeletonGrid() {
  return (
    <div
      data-testid="dashboard-skeleton-grid"
      className="overflow-hidden rounded-2xl border bg-card"
      role="status"
      aria-label="Loading dashboard overview"
    >
      <div className="animate-pulse bg-primary px-5 py-8 dark:bg-feature sm:px-8">
        <div className="h-8 w-48 rounded bg-primary-foreground/20 dark:bg-placeholder-surface" />
        <div className="mt-3 h-4 w-full max-w-md rounded bg-primary-foreground/15 dark:bg-placeholder-surface" />
      </div>
      <div className="grid gap-px bg-border sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="animate-pulse bg-card px-5 py-5 sm:px-6">
            <div className="h-4 w-1/2 rounded bg-muted" />
            <div className="mt-5 h-8 w-14 rounded bg-muted" />
            <div className="mt-3 h-3 w-3/4 rounded bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}

function AdminOverviewArtwork({ scene }: { scene: "report" | "archive" }) {
  const isReport = scene === "report";

  return (
    <div
      aria-hidden="true"
      className={isReport ? styles.reportFrame : styles.archiveFrame}
    >
      <div className={isReport ? styles.reportArtwork : styles.archiveArtwork}>
        <div className={styles.artCanvas}>
          <div className={styles.artBody} />
          <div className={styles.artAccents} />
          {!isReport && <div className={styles.archiveBookmark} />}
        </div>
      </div>
    </div>
  );
}

export function DashboardSummaryPanel({
  summary,
  displayName,
  greetingFormat,
}: {
  summary: DashboardSummary;
  displayName?: string;
  greetingFormat?: number;
}) {
  const isAdmin = summary.role === "admin";
  const showArchiveArtwork = isAdmin && summary.cards.length % 2 === 1;
  const primaryAction: DashboardAttentionItem | DashboardQuickAction | undefined =
    summary.attentionItems.length > 0
      ? summary.attentionItems[0]
      : summary.quickActions[0];
  const actionLink = primaryAction ? (
    <Link
      href={primaryAction.href}
      className={cn(
        "inline-flex max-w-full items-center gap-3 rounded-full bg-primary-foreground px-5 py-3 text-sm font-semibold text-primary shadow-sm outline-none transition-[background-color,transform] duration-200 hover:bg-accent [[data-motion=on]_&:hover]:scale-[1.02] focus-visible:ring-2 focus-visible:ring-brand-gold focus-visible:ring-offset-2 focus-visible:ring-offset-primary dark:bg-primary dark:text-primary-foreground dark:hover:bg-primary-hover dark:focus-visible:ring-ring dark:focus-visible:ring-offset-feature lg:shrink-0 lg:px-6",
        !isAdmin && "lg:max-w-[40%]",
      )}
    >
      {"title" in primaryAction ? primaryAction.title : primaryAction.label}
      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
    </Link>
  ) : null;

  return (
    <div className="flex-1 space-y-8">
      <section
        className={cn(
          "relative flex min-h-[19rem] flex-col justify-center rounded-2xl bg-primary px-5 py-6 text-primary-foreground shadow-[0_18px_45px_rgba(77,25,28,0.16)] max-[374px]:min-h-[22.5rem] min-[560px]:max-sm:min-h-[17.25rem] dark:bg-feature dark:text-feature-foreground dark:shadow-lifted sm:px-8 sm:py-7 lg:min-h-[14.5rem] lg:px-10 xl:px-12",
          isAdmin ? cn(styles.adminBanner, "py-5 lg:px-8 lg:py-4 xl:px-10") : "overflow-hidden",
        )}
      >
        <span className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]" aria-hidden="true">
          <span className="absolute inset-x-0 top-0 h-px bg-brand-gold" />
        </span>
        {isAdmin && <div className={styles.adminIllustration} aria-hidden="true" />}
        <div
          className={isAdmin
            ? cn(styles.adminContent, "relative flex flex-col gap-3 sm:gap-4 lg:gap-3")
            : "flex flex-col items-start gap-7 lg:flex-row lg:items-center lg:justify-between lg:gap-10"}
        >
          <div className={cn("min-w-0 max-w-4xl", isAdmin ? "space-y-2 sm:space-y-3 lg:space-y-2" : "space-y-3")}>
            <p className={cn("font-semibold uppercase tracking-wider text-brand-gold", isAdmin ? "text-base" : "text-sm")}>
              {summary.roleLabel} Workspace
            </p>
            <h1 className={cn(
              "whitespace-pre-line text-balance font-semibold tracking-[-0.03em] [overflow-wrap:anywhere]",
              isAdmin
                ? "text-[2rem]/tight sm:text-[2.375rem]/tight lg:ml-4 xl:ml-6 xl:text-[2.625rem]/tight"
                : "text-3xl/tight sm:text-4xl/tight xl:text-[2.5rem]/tight",
            )}>
              {getWorkspaceGreeting(summary.lastUpdatedIso, displayName, greetingFormat)}
            </h1>
          </div>

          {isAdmin ? (
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 sm:gap-y-4">
              <p className="text-base leading-snug dark:text-feature-muted">{summary.subtitle}</p>
              {actionLink}
            </div>
          ) : actionLink}
        </div>
      </section>

      {summary.cards.length === 0 ? (
        <EmptyOverview roleLabel={summary.roleLabel} />
      ) : (
        <>
          <div
            className={cn(
              "grid items-start gap-6",
              summary.journey
                ? "xl:grid-cols-[minmax(0,1.45fr)_minmax(19rem,0.75fr)]"
                : "xl:grid-cols-[minmax(0,1.3fr)_minmax(20rem,0.7fr)]",
            )}
          >
            {isAdmin ? (
              <div className="flex min-w-0 flex-col self-stretch">
                <AttentionPanel items={summary.attentionItems} isAdmin />
                <AdminOverviewArtwork scene="report" />
              </div>
            ) : (
              <AttentionPanel items={summary.attentionItems} />
            )}
            {summary.journey ? (
              <JourneyPanel journey={summary.journey} />
            ) : (
              <ContinueWorkPanel actions={summary.quickActions} />
            )}
          </div>

          {summary.journey ? (
            <ContinueWorkPanel actions={summary.quickActions} />
          ) : null}

          <section aria-labelledby="dashboard-at-a-glance" className="space-y-3">
            <div>
              <h2
                id="dashboard-at-a-glance"
                className="text-xl font-semibold tracking-[-0.02em]"
              >
                At a glance
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Supporting figures from your current PGSMS records.
              </p>
            </div>
            <div
              className={cn(
                "grid gap-px rounded-2xl border bg-border dark:bg-card sm:grid-cols-2 xl:grid-cols-4",
                showArchiveArtwork ? styles.archiveGrid : "overflow-hidden",
              )}
            >
              {summary.cards.map((card) => (
                <DashboardKpi key={card.id} card={card} />
              ))}
              {showArchiveArtwork && (
                <div className="relative hidden min-w-0 bg-card dark:outline dark:outline-1 dark:outline-border sm:block">
                  <AdminOverviewArtwork scene="archive" />
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
