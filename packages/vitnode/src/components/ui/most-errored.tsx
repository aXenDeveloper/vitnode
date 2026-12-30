import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  CheckIcon,
  CircleNotchIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { AnimatePresence } from "motion/react";
import React from "react";

import { DateFormat } from "@/components/date-format";
import { MotionFeatures } from "@/components/motion-features";
import { GlidingStepText } from "@/components/step-transition";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "./accordion";
import { ActionSwapIcon, ActionSwapText } from "./action-swap";
import { Button } from "./button";
import {
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardIcon,
  CardPanel,
  type CardProps,
  CardTitle,
} from "./card";
import { FEEDBACK_TONE_TEXT } from "./feedback-tone";
import { RevealRow } from "./reveal-row";
import { moveRowFocus } from "./row-focus";
import { SlidingNumber } from "./sliding-number";
import { ValueSwap } from "./value-swap";

/** Something that can fail: a job, a plugin, a service. */
export interface MostErroredSource {
  /** The error it hits most. Shown as text. */
  error?: string;
  failed: number;
  /** Latest failures, newest first. The first three show when the row opens. */
  failures?: readonly {
    at: Date | string;
    id: number | string;
    message: string;
  }[];
  id: string;
  name: string;
  /** `cleared` means a retry passed. Set `failed` to 0 with it. */
  state?: "cleared" | "retrying";
  /** How many runs `failed` is out of. */
  total?: number;
}

/** Inputs for a ranking of failure sources in one snapshot. */
export interface MostErroredProps {
  className?: string;
  /** Text in the reader's language. */
  labels: {
    /** Under the name of a source whose retry passed. */
    cleared?: string;
    /** Beside the total, such as "failed". */
    failed: string;
    /** Under the ranking: who fails most often for its number of runs, 1 run in `every`. */
    note?: (name: string, every: number) => string;
    /** After a count, such as "of 96". */
    of: (total: number) => string;
    /** Replaces the retry button once everything passed. */
    passed?: string;
    /** Retry button, such as "Retry 9 failed". */
    retry?: (failed: number) => string;
    retrying?: string;
    /** Under the total, such as "of 312 runs". */
    total: (total: number) => string;
  };
  /** Maximum rows to show. Defaults to five. */
  limit?: number;
  /**
   * Retries a source's failed runs. Set its state to `retrying`, then to
   * `cleared`. Needs the retry labels.
   */
  onRetry?: (id: string) => void;
  /** The period or scope of the counts. */
  period?: string;
  /** Sources with failures, in any order. */
  sources: readonly MostErroredSource[];
  title: string;
  /** Surface of the card. */
  variant?: CardProps["variant"];
}

/** Matches `--motion-collapse`, the time a row takes to close. */
const SETTLE_MS = 200;

const RetryAction = ({
  labels,
  onRetry,
  source,
}: Pick<MostErroredProps, "labels"> & {
  onRetry: () => void;
  source: MostErroredSource;
}) => {
  const isRetrying = source.state === "retrying";
  const isCleared = source.state === "cleared";

  return (
    <ValueSwap
      // The padding leaves room for the button's focus ring.
      className="-m-1 min-h-10 w-fit p-1 pointer-coarse:min-h-13"
      swapKey={isCleared ? "cleared" : "button"}
    >
      {isCleared ? (
        <span className="text-foreground flex items-center gap-1.5 font-medium">
          <CheckIcon aria-hidden className="text-success size-4" />
          {labels.passed}
        </span>
      ) : (
        <Button
          disabled={isRetrying}
          focusableWhenDisabled
          onClick={onRetry}
          size="sm"
          type="button"
          variant="outline"
        >
          <ActionSwapIcon value={isRetrying ? "retrying" : "retry"}>
            {isRetrying ? (
              <CircleNotchIcon
                aria-hidden
                className="motion-safe:animate-spin"
              />
            ) : (
              <ArrowClockwiseIcon aria-hidden />
            )}
          </ActionSwapIcon>
          <ActionSwapText value={isRetrying ? "retrying" : "retry"}>
            {isRetrying ? labels.retrying : labels.retry?.(source.failed)}
          </ActionSwapText>
        </Button>
      )}
    </ValueSwap>
  );
};

const Summary = ({
  hasPanel,
  labels,
  max,
  source,
}: Pick<MostErroredProps, "labels"> & {
  hasPanel: boolean;
  max: number;
  source: MostErroredSource;
}) => {
  const { failed, name, total } = source;
  const error = source.state === "cleared" ? labels.cleared : source.error;

  return (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-1.5 font-medium">
          <bdi className="min-w-0 wrap-anywhere">{name}</bdi>
          {hasPanel ? (
            <CaretDownIcon
              aria-hidden
              className="text-muted-foreground ease-fluid size-3.5 shrink-0 transition-transform duration-(--motion-collapse) group-aria-expanded/accordion-trigger:rotate-180 motion-reduce:transition-none"
            />
          ) : null}
        </span>
        {error ? (
          <ValueSwap
            className="text-muted-foreground font-normal"
            swapKey={error}
          >
            {error}
          </ValueSwap>
        ) : null}
      </span>
      <span className="flex w-20 shrink-0 flex-col items-end gap-2 @sm:w-28">
        <span className="text-muted-foreground flex items-center gap-1 font-normal whitespace-nowrap tabular-nums">
          <SlidingNumber
            className={cn(
              "ease-fluid font-medium transition-colors duration-200",
              failed > 0 && FEEDBACK_TONE_TEXT.destructive,
            )}
            value={failed}
          />
          {total === undefined ? null : labels.of(total)}
        </span>
        <span
          aria-hidden
          className="bg-muted h-1.5 w-full overflow-hidden rounded-full"
        >
          <span
            className="bg-destructive ease-fluid block h-full origin-left rounded-full transition-transform duration-300 motion-reduce:transition-none rtl:origin-right"
            style={{ transform: `scaleX(${Math.min(failed / max, 1)})` }}
          />
        </span>
      </span>
    </>
  );
};

const Failures = ({
  failures,
}: Required<Pick<MostErroredSource, "failures">>) => (
  <ol className="flex flex-col gap-2">
    {failures.slice(0, 3).map(({ at, id, message }) => (
      <li
        className="grid grid-cols-1 gap-x-4 @sm:grid-cols-[--spacing(28)_minmax(0,1fr)]"
        key={id}
      >
        <span className="text-foreground tabular-nums">
          <DateFormat date={at} timeOnly />
        </span>
        <span className="line-clamp-2 wrap-anywhere" title={message}>
          {message}
        </span>
      </li>
    ))}
  </ol>
);

const mostOften = (sources: readonly MostErroredSource[]) => {
  let worst: undefined | { every: number; name: string; rate: number };
  for (const { failed, name, total } of sources) {
    if (!total || failed <= 0) continue;
    const rate = failed / total;
    if (!worst || rate > worst.rate) {
      worst = { every: Math.round(total / failed), name, rate };
    }
  }

  return worst;
};

/**
 * Failure sources ranked by count, each with a bar against the worst one and
 * its latest failures inside. The order and the bars hold while a row is open
 * and settle when it closes. Renders its own Card, or nothing without sources.
 *
 * @example
 * <MostErrored labels={labels} sources={[{ failed: 3, id: "mail", name: "Mail" }]} title="Most errored" />
 */
export const MostErrored = ({
  className,
  labels,
  limit = 5,
  onRetry,
  period,
  sources,
  title,
  variant = "secondary",
}: MostErroredProps) => {
  const titleId = React.useId();
  const [open, setOpen] = React.useState<string[]>([]);
  const [held, setHeld] = React.useState<null | {
    ids: string[];
    max: number;
  }>(null);
  const [announced, setAnnounced] = React.useState<string>();

  const isOpen = sources.some(({ id }) => open.includes(id));
  const isHeld = held !== null;

  React.useEffect(() => {
    if (isOpen || !isHeld) return;
    // Let the row close first, then move it to its new place.
    const timer = setTimeout(() => setHeld(null), SETTLE_MS);

    return () => clearTimeout(timer);
  }, [isHeld, isOpen]);

  if (!sources.length) return null;

  // Sorting is stable: ties keep the order they came in.
  const ranked = sources.toSorted((a, b) => b.failed - a.failed);
  const place = (id: string) => {
    const index = held?.ids.indexOf(id) ?? -1;

    return index === -1 ? Number.POSITIVE_INFINITY : index;
  };
  const rows = (
    isHeld
      ? ranked.toSorted((a, b) => {
          const [first, second] = [place(a.id), place(b.id)];

          return first === second ? 0 : first - second;
        })
      : ranked
  ).slice(0, Math.max(0, limit));
  const max = Math.max(isHeld ? held.max : 0, ranked[0]?.failed ?? 0, 1);
  const failed = sources.reduce((sum, source) => sum + source.failed, 0);
  const total = sources.every(source => source.total !== undefined)
    ? sources.reduce((sum, source) => sum + (source.total ?? 0), 0)
    : undefined;
  const often = labels.note ? mostOften(sources) : undefined;
  const note = often && labels.note?.(often.name, often.every);
  const retried = sources.find(({ id }) => id === announced);
  const status =
    retried?.state === "retrying"
      ? labels.retrying
      : retried?.state === "cleared"
        ? labels.passed
        : undefined;

  return (
    <Card
      aria-labelledby={titleId}
      className={className}
      data-slot="most-errored"
      render={<section />}
      variant={variant}
    >
      <CardHeader>
        <CardIcon className="text-destructive">
          <WarningCircleIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle id={titleId} render={<h3 />}>
          {title}
        </CardTitle>
        {period ? <CardDescription>{period}</CardDescription> : null}
        <CardAction className="flex-col items-end gap-0.5">
          <span className="flex items-baseline gap-1.5">
            <SlidingNumber
              className="text-3xl font-medium tracking-tight"
              value={failed}
            />
            <span className="text-muted-foreground">{labels.failed}</span>
          </span>
          {total === undefined ? null : (
            <span className="text-muted-foreground text-xs tabular-nums">
              {labels.total(total)}
            </span>
          )}
        </CardAction>
      </CardHeader>
      <CardPanel className="@container">
        <MotionFeatures withLayoutAndDrag>
          <Accordion
            aria-labelledby={titleId}
            onKeyDown={event => {
              moveRowFocus(event);
              const [current] = open;
              if (event.key !== "Escape" || current === undefined) return;
              event.stopPropagation();
              setOpen([]);
              const index = rows.findIndex(({ id }) => id === current);
              event.currentTarget
                .querySelectorAll("li[data-row]")
                [index]?.querySelector<HTMLElement>("button")
                ?.focus();
            }}
            onValueChange={values => {
              const next = values.map(String);
              if (next.length && !isOpen) {
                setHeld({ ids: rows.map(({ id }) => id), max });
              }
              setOpen(next);
            }}
            render={<ol />}
            value={open}
          >
            <AnimatePresence initial={false}>
              {rows.map(source => {
                const failures = source.failures ?? [];
                const canRetry =
                  onRetry !== undefined && labels.retry !== undefined;
                const hasPanel = failures.length > 0 || canRetry;
                const summary = (
                  <Summary
                    hasPanel={hasPanel}
                    labels={labels}
                    max={max}
                    source={source}
                  />
                );

                return (
                  <RevealRow
                    className="bg-background dark:bg-card not-last:border-b"
                    data-row
                    key={source.id}
                    layout="position"
                    layoutDependency={rows.map(({ id }) => id).join("\n")}
                  >
                    <AccordionItem value={source.id}>
                      {hasPanel ? (
                        <AccordionTrigger className="gap-3 rounded-none px-(--card-spacing) [&>[data-slot=accordion-trigger-icon]]:hidden">
                          {summary}
                        </AccordionTrigger>
                      ) : (
                        <div className="flex items-center gap-3 px-(--card-spacing) py-3">
                          {summary}
                        </div>
                      )}
                      {hasPanel ? (
                        <AccordionContent className="@container flex flex-col gap-4 px-(--card-spacing) pb-4">
                          {failures.length ? (
                            <Failures failures={failures} />
                          ) : null}
                          {canRetry ? (
                            <RetryAction
                              labels={labels}
                              onRetry={() => {
                                setAnnounced(source.id);
                                onRetry(source.id);
                              }}
                              source={source}
                            />
                          ) : null}
                        </AccordionContent>
                      ) : null}
                    </AccordionItem>
                  </RevealRow>
                );
              })}
            </AnimatePresence>
          </Accordion>
        </MotionFeatures>
      </CardPanel>
      {note ? (
        <CardFooter className="text-sm">
          <GlidingStepText>{note}</GlidingStepText>
        </CardFooter>
      ) : null}
      <span className="sr-only" role="status">
        {retried && status ? `${retried.name}: ${status}` : ""}
      </span>
    </Card>
  );
};
