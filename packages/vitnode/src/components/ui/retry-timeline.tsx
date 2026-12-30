import {
  CheckIcon,
  ClockIcon,
  PauseIcon,
  ProhibitIcon,
  SpinnerGapIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useFormatter, useLocale } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

import { ActionSwapIcon } from "./action-swap";
import { AutoHeight } from "./auto-height";
import { FEEDBACK_TONE_TEXT } from "./feedback-tone";
import { SlidingNumber } from "./sliding-number";
import { countFormatter } from "./sliding-number-utils";
import { ValueSwap } from "./value-swap";

/** How an attempt ended, or that it's still going. */
export type RetryStatus = "cancelled" | "failed" | "running" | "succeeded";

/** One try that has started. */
export interface RetryAttempt {
  /** What happened, such as the error. Pass only text the viewer may read. */
  details?: React.ReactNode;
  /** How long it ran. Leave it out while running or when unknown. */
  durationMs?: number;
  startedAt: Date | number | string;
  status: RetryStatus;
}

/**
 * The try that hasn't started. `at` counts down to a start time, and `heldMs`
 * shows a countdown someone stopped, with the time it had left. The caller
 * runs the job: the countdown only shows the time.
 */
export type RetryNext = {
  /** What it's waiting for, such as the backoff rule. */
  details?: React.ReactNode;
  /** The full wait after the last attempt, shown on the line. */
  waitMs: number;
} & (
  | { at: Date | number | string; heldMs?: never }
  | { at?: never; heldMs: number }
);

type NodeStatus = "held" | "waiting" | RetryStatus;

/** Text in the viewer's language. */
export interface RetryTimelineLabels {
  /** Names an attempt, such as "Attempt 2". */
  attempt: (number: number) => string;
  /** Names the whole timeline for screen readers. */
  attempts: string;
  /** Wraps the time left, such as "in 7s". */
  countdown: (time: React.ReactNode) => React.ReactNode;
  statuses: Record<NodeStatus, string>;
}

export interface RetryTimelineProps {
  /** Ordered oldest first. */
  attempts: readonly RetryAttempt[];
  className?: string;
  labels: RetryTimelineLabels;
  /** Leave it out when no more tries are planned. */
  next?: RetryNext;
}

const NODE: Record<NodeStatus, { icon: React.ReactNode; tone: string }> = {
  cancelled: {
    icon: <ProhibitIcon weight="duotone" />,
    tone: "bg-muted text-muted-foreground",
  },
  failed: {
    icon: <XIcon />,
    tone: `bg-destructive-soft ${FEEDBACK_TONE_TEXT.destructive}`,
  },
  held: {
    icon: <PauseIcon weight="duotone" />,
    tone: "bg-muted text-muted-foreground",
  },
  running: {
    icon: (
      <SpinnerGapIcon className="animate-spin motion-reduce:animate-none" />
    ),
    tone: `bg-primary/10 ${FEEDBACK_TONE_TEXT.info}`,
  },
  succeeded: {
    icon: <CheckIcon />,
    tone: `bg-success-soft ${FEEDBACK_TONE_TEXT.success}`,
  },
  waiting: {
    icon: <ClockIcon weight="duotone" />,
    tone: "bg-muted text-foreground",
  },
};

interface TimelineNode {
  details: React.ReactNode;
  durationMs: number | undefined;
  number: number;
  status: NodeStatus;
  time: React.ReactNode;
  waitMs: number;
}

const GLIDE = { duration: 0.25, ease: [0.22, 1, 0.36, 1] } as const;
const NONE = { duration: 0 } as const;
const LEAVE = { opacity: 0, transition: { duration: 0.1 } } as const;
const TICK_MS = 250;

const timeOf = (value: Date | number | string) => new Date(value).getTime();

const unitOptions = (unit: string) =>
  ({
    maximumFractionDigits: 1,
    style: "unit",
    unit,
    unitDisplay: "narrow",
  }) as const;

/** The two largest units, such as 1m 30s. Under 10 seconds keeps a decimal. */
const durationParts = (ms: number) => {
  const seconds = Math.max(ms, 0) / 1000;
  if (seconds < 9.95) {
    return [{ unit: "second", value: Math.round(seconds * 10) / 10 }];
  }
  const total = Math.round(seconds);
  const units = [
    { unit: "day", value: Math.floor(total / 86_400) },
    { unit: "hour", value: Math.floor(total / 3600) % 24 },
    { unit: "minute", value: Math.floor(total / 60) % 60 },
    { unit: "second", value: total % 60 },
  ];
  const first = units.findIndex(({ value }) => value > 0);

  return units.slice(first, first + 2).filter(({ value }) => value > 0);
};

/** Time since the first attempt, such as 0:07 or 1:02:30. */
const formatOffset = (ms: number) => {
  const total = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const seconds = String(total % 60).padStart(2, "0");

  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
    : `${minutes}:${seconds}`;
};

const subscribeToClock = (notify: () => void) => {
  const timer = setInterval(notify, TICK_MS);

  return () => clearInterval(timer);
};
const readClock = () => Math.floor(Date.now() / TICK_MS) * TICK_MS;
const subscribeToNothing = () => () => undefined;
const readNothing = () => null;

/** The time, or `null` when not ticking, on the server and while hydrating. */
const useClock = (isTicking: boolean) =>
  React.useSyncExternalStore<null | number>(
    isTicking ? subscribeToClock : subscribeToNothing,
    isTicking ? readClock : readNothing,
    readNothing,
  );

const Countdown = ({ ms }: { ms: number }) => {
  const locale = useLocale();

  return (
    <span className="inline-flex gap-1">
      {durationParts(Math.ceil(ms / 1000) * 1000).map(({ unit, value }) => (
        <SlidingNumber
          formatter={countFormatter(locale, false, unitOptions(unit))}
          key={unit}
          value={value}
        />
      ))}
    </span>
  );
};

/**
 * A job's attempts on one line. Waits between them read above the line, and
 * the next try counts down. Pick an attempt to read what happened. New
 * attempts are picked as they appear. Fills its container: put it in a card,
 * and keep Hold and Retry buttons in its footer. Render inside an intl
 * provider.
 *
 * @example
 * <RetryTimeline
 *   attempts={[{ startedAt, durationMs: 900, status: "failed", details: error }]}
 *   labels={labels}
 *   next={{ at: nextRunAt, waitMs: 4000 }}
 * />
 */
export const RetryTimeline = ({
  attempts,
  className,
  labels,
  next,
}: RetryTimelineProps) => {
  const id = React.useId();
  const format = useFormatter();
  const shouldReduceMotion = useReducedMotion();
  const now = useClock(next?.at !== undefined);
  const total = attempts.length + (next ? 1 : 0);
  const [picked, setPicked] = React.useState<null | {
    byKeyboard: boolean;
    index: number;
    total: number;
  }>(null);
  if (!total) return null;

  // A new attempt takes the selection back to the latest one.
  const isPicked = picked !== null && picked.total === total;
  const selected = isPicked ? picked.index : total - 1;
  const glide =
    shouldReduceMotion || (isPicked && picked.byKeyboard) ? NONE : GLIDE;

  const duration = (ms: number) =>
    durationParts(ms)
      .map(({ unit, value }) => format.number(value, unitOptions(unit)))
      .join(" ");
  const start = attempts.length ? timeOf(attempts[0].startedAt) : 0;
  const remaining = next
    ? (next.heldMs ??
      (now === null
        ? next.waitMs
        : Math.min(Math.max(timeOf(next.at) - now, 0), next.waitMs)))
    : 0;
  const countdown = labels.countdown(<Countdown ms={remaining} />);

  const nodes: TimelineNode[] = [
    ...attempts.map((attempt, index): TimelineNode => {
      const startedAt = timeOf(attempt.startedAt);
      const before = attempts.at(index - 1);

      return {
        details: attempt.details,
        durationMs: attempt.durationMs,
        number: index + 1,
        status: attempt.status,
        time: formatOffset(startedAt - start),
        waitMs:
          index && before
            ? startedAt - timeOf(before.startedAt) - (before.durationMs ?? 0)
            : 0,
      };
    }),
    ...(next
      ? [
          {
            details: next.details,
            durationMs: undefined,
            number: total,
            status: next.at === undefined ? "held" : "waiting",
            time: countdown,
            waitMs: next.waitMs,
          } satisfies TimelineNode,
        ]
      : []),
  ];
  const waits = nodes.slice(1).map(({ waitMs }) => Math.max(waitMs, 1));
  const shortest = Math.min(...waits);
  const current = nodes[selected];
  const last = nodes[total - 1];

  const pick = (index: number, byKeyboard: boolean) =>
    setPicked({ byKeyboard, index, total });

  return (
    <MotionFeatures withLayoutAndDrag>
      <div
        className={cn("flex min-w-0 flex-col gap-3 text-sm", className)}
        data-slot="retry-timeline"
      >
        <div
          aria-label={labels.attempts}
          className="no-scrollbar relative -mx-1 flex overflow-x-auto overscroll-x-contain px-3 pt-1 pb-1 tabular-nums"
          onKeyDown={event => {
            const target = {
              ArrowDown: selected + 1,
              ArrowLeft: selected - 1,
              ArrowRight: selected + 1,
              ArrowUp: selected - 1,
              End: total - 1,
              Home: 0,
            }[event.key];
            if (target === undefined) return;
            event.preventDefault();
            const index = Math.min(Math.max(target, 0), total - 1);
            pick(index, true);
            event.currentTarget
              .querySelectorAll<HTMLElement>('[role="radio"]')
              [index]?.focus();
          }}
          role="radiogroup"
        >
          <AnimatePresence initial={false} mode="popLayout">
            {nodes.flatMap((node, index) => [
              index > 0 && (
                <m.div
                  aria-hidden
                  exit={LEAVE}
                  key={`wait-${node.number}`}
                  className="flex min-w-8 basis-0 flex-col items-center"
                  style={{
                    // Longer waits get longer lines, without squeezing the rest.
                    flexGrow: Math.min(
                      1 + Math.log2(waits[index - 1] / shortest) / 4,
                      2.5,
                    ),
                  }}
                >
                  <m.span
                    animate={{ opacity: 1 }}
                    className="text-muted-foreground h-4 px-1 text-xs leading-4 whitespace-nowrap"
                    initial={{ opacity: 0 }}
                    layout="position"
                    layoutDependency={total}
                    transition={glide}
                  >
                    {duration(node.waitMs)}
                  </m.span>
                  <m.span
                    className="relative flex h-8 w-full items-center px-1.5"
                    layout
                    layoutDependency={total}
                    transition={glide}
                  >
                    <m.span
                      animate={{ opacity: 1, scaleX: 1 }}
                      className="relative h-px w-full origin-left rtl:origin-right"
                      initial={
                        shouldReduceMotion
                          ? { opacity: 0 }
                          : { opacity: 0, scaleX: 0 }
                      }
                      transition={shouldReduceMotion ? NONE : GLIDE}
                    >
                      <span
                        className={cn(
                          "border-muted-foreground/60 absolute inset-0 border-t border-dashed transition-opacity duration-200 motion-reduce:transition-none",
                          index < attempts.length && "opacity-0",
                        )}
                      />
                      <span
                        className={cn(
                          "border-muted-foreground/40 absolute inset-0 border-t transition-opacity duration-200 motion-reduce:transition-none",
                          index >= attempts.length && "opacity-0",
                        )}
                      />
                    </m.span>
                  </m.span>
                </m.div>
              ),
              <m.div
                exit={LEAVE}
                key={node.number}
                animate={{ opacity: 1, scale: 1 }}
                className="flex w-8 shrink-0 flex-col items-center gap-1 pt-4"
                initial={
                  shouldReduceMotion
                    ? { opacity: 0 }
                    : { opacity: 0, scale: 0.8 }
                }
                layout="position"
                layoutDependency={total}
                transition={shouldReduceMotion ? NONE : GLIDE}
              >
                <button
                  aria-checked={index === selected}
                  aria-controls={`${id}-details`}
                  aria-label={`${labels.attempt(node.number)}, ${labels.statuses[node.status]}`}
                  className={cn(
                    "ease-fluid focus-visible:outline-ring relative isolate flex size-8 cursor-pointer items-center justify-center rounded-full transition-[background-color,color,scale] duration-200 focus-visible:outline-2 focus-visible:outline-offset-4 motion-safe:active:scale-95 motion-reduce:transition-none pointer-coarse:after:absolute pointer-coarse:after:-inset-1.5 [&_svg]:size-4",
                    NODE[node.status].tone,
                  )}
                  data-status={node.status}
                  onClick={event => pick(index, event.detail === 0)}
                  role="radio"
                  tabIndex={index === selected ? 0 : -1}
                  type="button"
                >
                  {index === selected && (
                    <m.span
                      className="ring-primary pointer-events-none absolute -inset-1 rounded-full ring-2"
                      layoutDependency={`${selected}:${total}`}
                      layoutId={`${id}-selected`}
                      transition={glide}
                    />
                  )}
                  <ActionSwapIcon value={node.status}>
                    {NODE[node.status].icon}
                  </ActionSwapIcon>
                </button>
                <span
                  className={cn(
                    "mt-0.5 text-xs leading-4 whitespace-nowrap transition-colors duration-150 motion-reduce:transition-none",
                    index === selected
                      ? "text-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {node.time}
                </span>
              </m.div>,
            ])}
          </AnimatePresence>
        </div>

        <div className="bg-muted/60 rounded-md" id={`${id}-details`}>
          <AutoHeight instant={isPicked && picked.byKeyboard}>
            <ValueSwap
              className="w-full items-start"
              swapKey={`${selected}:${current.status}`}
            >
              <span className="flex w-full min-w-0 flex-col gap-1 p-3 leading-relaxed wrap-anywhere">
                <span className="text-muted-foreground flex flex-wrap items-baseline gap-x-1.5 tabular-nums">
                  <span className="text-foreground font-medium">
                    {labels.attempt(selected + 1)}
                  </span>
                  {current.status !== "waiting" && (
                    <>
                      <span aria-hidden>·</span>
                      <span>{labels.statuses[current.status]}</span>
                    </>
                  )}
                  <span aria-hidden>·</span>
                  <span>{current.time}</span>
                  {current.durationMs !== undefined && (
                    <>
                      <span aria-hidden>·</span>
                      <span>{duration(current.durationMs)}</span>
                    </>
                  )}
                </span>
                {current.details && <span>{current.details}</span>}
              </span>
            </ValueSwap>
          </AutoHeight>
        </div>
        <span className="sr-only" role="status">
          {`${labels.attempt(total)}, ${labels.statuses[last.status]}`}
        </span>
      </div>
    </MotionFeatures>
  );
};
