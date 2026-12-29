import type { ReactNode } from "react";

import {
  CheckCircleIcon,
  ClockIcon,
  PlayCircleIcon,
  PlusCircleIcon,
  RepeatIcon,
  StopCircleIcon,
  XCircleIcon,
} from "@phosphor-icons/react/ssr";

import { DateFormat } from "@/components/date-format";
import { SlidingNumber } from "@/components/ui/sliding-number";

/** The latest queue snapshot. A retry can clear the previous error and finish time. */
export interface RetrySnapshot {
  /** Number of attempts counted by the worker, including a running attempt. */
  attempts: number;
  /** Earliest time a worker can claim a pending job. */
  availableAt: Date | string;
  /** When the job reached its terminal state, if recorded. */
  completedAt?: Date | null | string;
  /** When the job entered the queue. */
  createdAt: Date | string;
  /** Latest diagnostic safe to show to the viewer. */
  lastError?: null | string;
  /** Current attempt limit, which a manual retry may extend. */
  maxAttempts: number;
  /** Start of the current worker lease, if recorded. */
  reservedAt?: Date | null | string;
  /** Determines which timestamps are meaningful. */
  status: "cancelled" | "completed" | "failed" | "pending" | "processing";
}

const Step = ({
  children,
  icon,
  label,
}: {
  children: ReactNode;
  icon: ReactNode;
  label: string;
}) => (
  <li className="group/step flex min-w-0 gap-3">
    <span aria-hidden className="flex shrink-0 flex-col items-center gap-1">
      {icon}
      <span className="border-border mb-1 flex-1 border-s group-last/step:hidden" />
    </span>
    <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1 pb-4 group-last/step:pb-0">
      <span className="font-medium">{label}</span>
      {children}
    </div>
  </li>
);

/**
 * Shows the current attempt count and the milestones the queue still records.
 * Supply labels in the viewer’s language and render inside an intl provider.
 * @example
 * <RetryTimeline job={row} labels={labels} />
 */
export const RetryTimeline = ({
  job,
  labels,
}: {
  /** Latest state from the queue, without per-attempt history. */
  job: RetrySnapshot;
  /** Translated milestone names and error label. */
  labels: Record<
    | "attempts"
    | "availableAt"
    | "createdAt"
    | "finished"
    | "lastError"
    | "started",
    string
  >;
}) => {
  const { status } = job;
  const terminal = status !== "pending" && status !== "processing";

  return (
    <ol
      aria-label={labels.attempts}
      className="[&_time]:text-muted-foreground w-full max-w-prose min-w-0 text-sm leading-relaxed wrap-anywhere whitespace-normal [&_svg]:size-5 [&_time]:tabular-nums"
      data-slot="retry-timeline"
    >
      <Step icon={<PlusCircleIcon weight="duotone" />} label={labels.createdAt}>
        <DateFormat date={job.createdAt} showFullDate updateInterval={0} />
      </Step>
      <Step icon={<RepeatIcon />} label={labels.attempts}>
        <span className="inline-flex items-baseline gap-1 tabular-nums">
          <SlidingNumber value={job.attempts} />
          <span className="text-muted-foreground">/</span>
          <SlidingNumber value={job.maxAttempts} />
        </span>
        {job.lastError && (
          <p className="basis-full leading-relaxed whitespace-pre-wrap">
            <span className="text-destructive block font-medium">
              {labels.lastError}
            </span>
            {job.lastError}
          </p>
        )}
      </Step>
      {status === "pending" && (
        <Step icon={<ClockIcon weight="duotone" />} label={labels.availableAt}>
          <DateFormat date={job.availableAt} showFullDate updateInterval={0} />
        </Step>
      )}
      {status === "processing" && job.reservedAt && (
        <Step icon={<PlayCircleIcon weight="duotone" />} label={labels.started}>
          <DateFormat date={job.reservedAt} showFullDate updateInterval={0} />
        </Step>
      )}
      {terminal && job.completedAt && (
        <Step
          icon={
            status === "completed" ? (
              <CheckCircleIcon className="text-success" weight="duotone" />
            ) : status === "failed" ? (
              <XCircleIcon className="text-destructive" weight="duotone" />
            ) : (
              <StopCircleIcon weight="duotone" />
            )
          }
          label={labels.finished}
        >
          <DateFormat date={job.completedAt} showFullDate updateInterval={0} />
        </Step>
      )}
    </ol>
  );
};
