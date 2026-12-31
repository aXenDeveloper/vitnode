import {
  ArrowRightIcon,
  CheckCircleIcon,
  ClockIcon,
  GearIcon,
  ProhibitIcon,
  SpinnerGapIcon,
  XCircleIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { useNow, useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { Skeleton } from "@/components/ui/skeleton";
import { lineIcon } from "@/lib/line-icon";
import { useAdminIdentity } from "@/tanstack/admin/identity";
import { useAdminPermission } from "@/tanstack/admin/permissions";
import { AdminLink } from "@/views/admin/layouts/admin-link";
import { ADMIN_DEBUG_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";
import { LoadErrorEmpty } from "@/views/error/load-error";

import type { AdminCronSummary } from "./summary-query";

import {
  type BackgroundJobsVerdict,
  backgroundJobsVerdictOf,
  elapsedPartsOf,
  schedulerProblemOf,
  type SchedulerProblem,
  type SchedulerStatus,
  schedulerStatusOf,
} from "./background-jobs-status";
import { cronSummaryQueryOptions } from "./summary-query";

const ADMIN_UNFINISHED_JOBS_HREF = "/admin/core/debug/queue";
const ADMIN_CRON_HREF = "/admin/core/debug/cron";

const LINK_CLASS =
  "text-primary inline-flex items-center gap-1 text-sm font-medium underline-offset-4 hover:underline";

const MORE_LINK_CLASS =
  "text-muted-foreground w-fit py-1 text-xs underline-offset-4 hover:underline";

const VERDICT_ICON: Record<BackgroundJobsVerdict, React.ElementType> = {
  down: ProhibitIcon,
  failed: XCircleIcon,
  first_run: ClockIcon,
  idle: CheckCircleIcon,
  running: lineIcon(SpinnerGapIcon),
};

const VERDICT_TONE: Record<BackgroundJobsVerdict, string> = {
  down: "text-destructive",
  failed: "text-destructive",
  first_run: "text-muted-foreground",
  idle: "text-success",
  running: "text-primary",
};

const STATUS_TONE: Record<SchedulerStatus, { dot: string; text: string }> = {
  not_set_up: { dot: "bg-destructive", text: "text-destructive" },
  running: { dot: "bg-success", text: "text-success" },
  stopped: { dot: "bg-destructive", text: "text-destructive" },
  waiting: { dot: "bg-muted-foreground/50", text: "text-muted-foreground" },
  wrong_secret: { dot: "bg-destructive", text: "text-destructive" },
};

// Reserve the verdict, recent failures, scheduler and footer as one unit.
// Below 32rem the scheduler wraps, and below 24rem the verdict does too.
const jobsLayout =
  "flex flex-1 flex-col gap-4 @3xs/widget:min-h-88 @sm/widget:min-h-82 @lg/widget:min-h-76";

const BackgroundJobsSkeleton = () => (
  <div aria-hidden="true" className={jobsLayout}>
    <div className="flex items-start gap-2.5">
      <Skeleton className="size-8 shrink-0 rounded-lg" />
      <div className="flex flex-1 flex-col gap-2">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-4 w-full max-w-sm" />
      </div>
    </div>
    <div className="flex flex-col gap-2 border-t pt-3">
      <Skeleton className="h-3 w-24" />
      {Array.from({ length: 2 }, (_, index) => (
        <Skeleton className="h-5 w-full" key={index} />
      ))}
    </div>
    <Skeleton className="h-4 w-2/3" />
  </div>
);

const Elapsed = ({ startedAt }: { startedAt: string }) => {
  const t = useTranslations("admin.dashboard.widgets.background-jobs.elapsed");
  const now = useNow({ updateInterval: 1000 });
  const parts = elapsedPartsOf(new Date(startedAt), now);

  return (
    <span
      className="text-muted-foreground w-16 shrink-0 text-end text-xs tabular-nums"
      suppressHydrationWarning
    >
      {parts.hours > 0
        ? t("hours", parts)
        : parts.minutes > 0
          ? t("minutes", parts)
          : t("seconds", parts)}
    </span>
  );
};

const MoreLink = ({ count }: { count: number }) => {
  const t = useTranslations("admin.dashboard.widgets.background-jobs");
  const canOpenDebug = useAdminPermission(ADMIN_DEBUG_PERMISSIONS.view);
  if (!canOpenDebug || count <= 0) return null;

  return (
    <AdminLink className={MORE_LINK_CLASS} href={ADMIN_UNFINISHED_JOBS_HREF}>
      {t("more", { count })}
    </AdminLink>
  );
};

const VerdictTitle = ({
  queue,
  verdict,
}: {
  queue: AdminCronSummary["queue"];
  verdict: BackgroundJobsVerdict;
}) => {
  const t = useTranslations("admin.dashboard.widgets.background-jobs.verdict");
  const pending = queue?.pending ?? 0;

  switch (verdict) {
    case "down":
      return pending > 0
        ? t("down.title_stuck", { count: pending })
        : t("down.title");
    case "failed":
      return t("failed.title", { count: queue?.failed ?? 0 });
    case "first_run":
      return t("first_run.title");
    case "idle":
      return t("idle.title");
    case "running":
      return t("running.title", { count: queue?.processing ?? 0 });
  }
};

/** Why the scheduler doesn't run the tasks. */
const ProblemText = ({
  lastRun,
  problem,
}: {
  lastRun: AdminCronSummary["scheduler"]["lastRun"];
  problem: SchedulerProblem;
}) => {
  const t = useTranslations("admin.dashboard.widgets.background-jobs.problem");
  if (problem !== "stale") return t(problem);
  if (lastRun === null) return t("stale_never");

  return <>{t.rich("stale", { date: () => <DateFormat date={lastRun} /> })}</>;
};

/** How the queue is doing while the scheduler has no problem. */
const QueueSummary = ({
  queue,
  verdict,
}: {
  queue: AdminCronSummary["queue"];
  verdict: BackgroundJobsVerdict;
}) => {
  const t = useTranslations("admin.dashboard.widgets.background-jobs.verdict");
  if (verdict === "first_run") return t("first_run.desc");
  if (queue === null) return t("idle.desc_no_queue");
  if (verdict === "failed") {
    return queue.processing > 0
      ? t("failed.desc_busy", {
          running: queue.processing,
          waiting: queue.pending,
        })
      : t("failed.desc", { count: queue.failed });
  }
  if (verdict === "running") {
    return t("running.desc", {
      done: queue.completedLastDay,
      waiting: queue.pending,
    });
  }

  return t("idle.desc", { count: queue.completedLastDay });
};

const Verdict = ({ summary }: { summary: AdminCronSummary }) => {
  const verdict = backgroundJobsVerdictOf(summary);
  const problem = schedulerProblemOf(summary);
  const Icon = VERDICT_ICON[verdict];

  return (
    <div className="flex items-start gap-2.5">
      <span
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-lg bg-current/10",
          VERDICT_TONE[verdict],
        )}
      >
        <Icon
          aria-hidden
          className={cn(
            "size-5",
            verdict === "running" && "motion-safe:animate-spin",
          )}
          weight="duotone"
        />
      </span>
      <div aria-live="polite" className="flex min-w-0 flex-col gap-1">
        <p className="font-semibold text-balance">
          <VerdictTitle queue={summary.queue} verdict={verdict} />
        </p>
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {problem === null ? (
            <QueueSummary queue={summary.queue} verdict={verdict} />
          ) : (
            <ProblemText
              lastRun={summary.scheduler.lastRun}
              problem={problem}
            />
          )}
        </p>
      </div>
    </div>
  );
};

const RunningJobs = ({
  queue,
}: {
  queue: NonNullable<AdminCronSummary["queue"]>;
}) => {
  const t = useTranslations("admin.dashboard.widgets.background-jobs");
  if (queue.runningJobs.length === 0) return null;

  return (
    <section
      aria-labelledby="background-jobs-running"
      className="flex flex-col gap-2 border-t pt-3"
    >
      <h3
        className="text-muted-foreground text-xs font-medium"
        id="background-jobs-running"
      >
        {t("running_now")}
      </h3>
      <ul className="flex flex-col gap-2">
        {queue.runningJobs.map(job => (
          <li className="flex items-center gap-2 text-sm" key={job.id}>
            <SpinnerGapIcon
              aria-hidden="true"
              className="text-primary size-4 shrink-0 motion-safe:animate-spin"
            />
            <span
              className="min-w-0 flex-1 truncate font-mono text-xs"
              title={job.name}
            >
              {job.name}
            </span>
            {job.attempts > 1 ? (
              <span className="text-warn shrink-0 text-xs tabular-nums">
                <span aria-hidden="true">
                  {t("attempt", {
                    attempt: job.attempts,
                    max: job.maxAttempts,
                  })}
                </span>
                <span className="sr-only">
                  {t("attempt_label", {
                    attempt: job.attempts,
                    max: job.maxAttempts,
                  })}
                </span>
              </span>
            ) : null}
            <Elapsed startedAt={job.startedAt} />
          </li>
        ))}
      </ul>
      <MoreLink count={queue.processing - queue.runningJobs.length} />
    </section>
  );
};

const FailedJobs = ({
  queue,
}: {
  queue: NonNullable<AdminCronSummary["queue"]>;
}) => {
  const t = useTranslations("admin.dashboard.widgets.background-jobs");
  if (queue.failedJobs.length === 0) return null;

  return (
    <section
      aria-labelledby="background-jobs-failed"
      className="flex flex-col gap-2 border-t pt-3"
    >
      <h3
        className="text-muted-foreground text-xs font-medium"
        id="background-jobs-failed"
      >
        {t("latest_failures")}
      </h3>
      <ul className="flex flex-col gap-3">
        {queue.failedJobs.map(job => (
          <li className="flex items-start gap-2 text-sm" key={job.id}>
            <XCircleIcon
              aria-hidden="true"
              className="text-destructive mt-0.5 size-4 shrink-0"
              weight="duotone"
            />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex items-baseline gap-2">
                <span
                  className="min-w-0 flex-1 truncate font-mono text-xs font-medium"
                  title={job.name}
                >
                  {job.name}
                </span>
                <span className="text-muted-foreground shrink-0 text-xs">
                  <DateFormat date={job.failedAt} />
                </span>
              </span>
              <span
                className="text-muted-foreground line-clamp-2 text-xs leading-relaxed"
                title={job.lastError ?? undefined}
              >
                {job.lastError ?? t("no_error")}
              </span>
            </div>
          </li>
        ))}
      </ul>
      <MoreLink count={queue.failed - queue.failedJobs.length} />
    </section>
  );
};

const SchedulerLine = ({ summary }: { summary: AdminCronSummary }) => {
  const t = useTranslations(
    "admin.dashboard.widgets.background-jobs.scheduler",
  );
  const status = schedulerStatusOf(summary);
  const tone = STATUS_TONE[status];
  const { lastRun, nextRun, overdueTasks } = summary.scheduler;
  const healthy = status === "running" || status === "waiting";

  return (
    <p className="text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-0.5 border-t pt-3 text-sm">
      <span className="text-foreground inline-flex items-center gap-1.5 font-medium">
        <span
          aria-hidden="true"
          className={cn("size-2 shrink-0 rounded-full", tone.dot)}
        />
        {t("label")}
        <span aria-hidden="true">·</span>
        <span className={tone.text}>{t(`status.${status}`)}</span>
      </span>
      <span aria-hidden="true">·</span>
      <span>
        {lastRun === null
          ? t("never_ran")
          : t.rich("last_run", { date: () => <DateFormat date={lastRun} /> })}
      </span>
      {healthy && nextRun !== null ? (
        <>
          <span aria-hidden="true">·</span>
          <span>
            {t.rich("next_run", { date: () => <DateFormat date={nextRun} /> })}
          </span>
        </>
      ) : null}
      {overdueTasks > 0 ? (
        <>
          <span aria-hidden="true">·</span>
          <span className="text-warn">
            {t("overdue", { count: overdueTasks })}
          </span>
        </>
      ) : null}
    </p>
  );
};

export const BackgroundJobsWidget = () => {
  const t = useTranslations("admin.dashboard.widgets.background-jobs");
  const tGlobal = useTranslations("core.global");
  const adminUserId = useAdminIdentity();
  const canOpenDebug = useAdminPermission(ADMIN_DEBUG_PERMISSIONS.view);
  const canViewQueue = useAdminPermission(ADMIN_DEBUG_PERMISSIONS.queue);
  const query = useQuery(cronSummaryQueryOptions({ adminUserId }));

  if (query.isPending) {
    return (
      <div aria-busy="true" className="flex flex-1 flex-col" role="status">
        <span className="sr-only">{tGlobal("loading")}</span>
        <BackgroundJobsSkeleton />
      </div>
    );
  }

  if (query.isError) {
    return (
      <LoadErrorEmpty
        className="flex-1 p-0"
        description={t("load_error.desc")}
        icon={<GearIcon aria-hidden="true" weight="duotone" />}
        retry={{
          isLoading: query.isFetching,
          label: t("retry"),
          onClick: () => void query.refetch(),
          size: "sm",
        }}
        title={t("load_error.title")}
      />
    );
  }

  const summary = query.data;
  const queue = canViewQueue ? summary.queue : null;

  return (
    <div className={jobsLayout}>
      <Verdict summary={{ ...summary, queue }} />
      {queue === null ? null : (
        <>
          <RunningJobs queue={queue} />
          <FailedJobs queue={queue} />
        </>
      )}
      <SchedulerLine summary={summary} />

      {canOpenDebug ? (
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          {queue === null ? null : (
            <AdminLink className={LINK_CLASS} href={ADMIN_UNFINISHED_JOBS_HREF}>
              {t("unfinished_jobs")}
              <ArrowRightIcon
                aria-hidden="true"
                className="size-4 rtl:rotate-180"
              />
            </AdminLink>
          )}
          <AdminLink className={LINK_CLASS} href={ADMIN_CRON_HREF}>
            {t("cron")}
            <ArrowRightIcon
              aria-hidden="true"
              className="size-4 rtl:rotate-180"
            />
          </AdminLink>
        </div>
      ) : null}
    </div>
  );
};
