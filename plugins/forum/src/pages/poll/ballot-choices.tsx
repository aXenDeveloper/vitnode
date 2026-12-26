import { CheckCircleIcon } from "@phosphor-icons/react/ssr";
import { Checkbox } from "@vitnode/core/components/ui/checkbox";
import { Label } from "@vitnode/core/components/ui/label";
import {
  RadioGroup,
  RadioGroupItem,
} from "@vitnode/core/components/ui/radio-group";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import { cn } from "cn";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import {
  type ForumPollDescriptor,
  type ForumPollQuestion,
  type ForumPollViewer,
  pollOptionShare,
} from "@/polls/contract";

/** Render the same choice order for a ballot, its results and a local preview. */
const QuestionChoices = ({
  poll,
  ballotIds,
  results,
  selected,
  onSelect,
  pending,
  reveal,
}: {
  ballotIds?: number[];
  onSelect?: (next: number[]) => void;
  pending: boolean;
  poll: Pick<ForumPollDescriptor, "maxChoices" | "mode" | "options">;
  results: ForumPollViewer["results"];
  reveal: boolean;
  selected: number[];
}) => {
  const t = useTranslations("@vitnode/forum.polls");
  const locale = useLocale();
  const percent = React.useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        style: "percent",
        maximumFractionDigits: 0,
      }),
    [locale],
  );
  const counts = React.useMemo(
    () => new Map(results?.options.map(row => [row.id, row.votes])),
    [results],
  );
  const multiple = poll.mode === "multiple";
  const full = multiple && selected.length >= poll.maxChoices;
  const label = t(onSelect ? "vote.legend" : "results.label");
  const Wrapper = onSelect ? Label : "div";
  const rows = poll.options.map(option => {
    const checked = selected.includes(option.id);
    const mine = ballotIds?.includes(option.id);
    const votes = counts.get(option.id) ?? 0;
    const share = results ? pollOptionShare(votes, results.voters) : 0;
    const picked = onSelect ? checked : mine;
    return (
      <Wrapper
        className={cn(
          "text-foreground flex min-h-10 min-w-0 flex-col items-stretch gap-2 text-sm leading-6 font-medium",
          onSelect && [
            "has-focus-visible:ring-ring/50 min-h-12 cursor-pointer touch-manipulation justify-center rounded-lg border px-3 py-2.5 transition-colors duration-150 select-none has-focus-visible:ring-2 has-data-disabled:cursor-not-allowed has-data-disabled:opacity-60 motion-reduce:transition-none",
            checked
              ? "border-primary bg-primary/10 text-foreground dark:bg-primary/20"
              : "border-input bg-background/60 text-foreground not-has-data-disabled:hover:border-primary/60 not-has-data-disabled:active:bg-primary/10",
          ],
        )}
        key={option.id}
      >
        <span className="flex items-center gap-2 @sm:gap-3">
          {onSelect ? (
            multiple ? (
              <Checkbox
                checked={checked}
                className="border-muted-foreground/65 size-5 after:-inset-3"
                disabled={pending || (!checked && full)}
                onCheckedChange={next =>
                  onSelect(
                    next
                      ? [...selected, option.id]
                      : selected.filter(id => id !== option.id),
                  )
                }
              />
            ) : (
              <RadioGroupItem
                className="border-muted-foreground/65 size-5 after:-inset-3"
                disabled={pending}
                value={String(option.id)}
              />
            )
          ) : null}
          <span
            className={cn(
              "flex min-w-0 flex-1 items-center gap-1.5",
              !onSelect && mine && "font-semibold",
            )}
          >
            <span className="min-w-0 wrap-anywhere">{option.label}</span>
            {!onSelect && mine ? (
              <span
                className={cn(
                  "text-primary shrink-0",
                  reveal &&
                    "ease-fluid transition-[opacity,scale] duration-200 motion-reduce:transition-opacity starting:opacity-0 motion-safe:starting:scale-75",
                )}
                title={t("results.yours")}
              >
                <CheckCircleIcon
                  aria-hidden
                  className="size-4.5"
                  weight="duotone"
                />
                <span className="sr-only">{t("results.yours")}</span>
              </span>
            ) : null}
          </span>
          {results ? (
            <span className="flex shrink-0 items-center gap-2 leading-5 tabular-nums @sm:gap-4">
              <span className="text-muted-foreground inline-flex items-center gap-1 font-normal">
                <SlidingNumber value={votes} />
                {t("results.votes", { count: votes })}
              </span>
              <SlidingNumber
                className="min-w-12 justify-end font-semibold"
                formatter={percent}
                value={share}
              />
            </span>
          ) : null}
        </span>
        {results ? (
          <span
            aria-hidden
            className="bg-muted h-1.75 overflow-hidden rounded-full"
          >
            <span
              className={cn(
                "ease-fluid block h-full origin-left rounded-full transition-[transform,background-color] duration-250 motion-reduce:transition-none rtl:origin-right",
                picked ? "bg-primary" : "bg-muted-foreground/65",
                reveal && "motion-safe:starting:transform-[scaleX(0)]!",
              )}
              style={{ transform: `scaleX(${share})` }}
            />
          </span>
        ) : null}
      </Wrapper>
    );
  });
  return onSelect && !multiple ? (
    <RadioGroup
      aria-label={label}
      className="gap-2"
      onValueChange={value => onSelect([Number(value)])}
      value={selected[0] === undefined ? null : String(selected[0])}
    >
      {rows}
    </RadioGroup>
  ) : (
    <div
      aria-label={label}
      className={cn("flex flex-col gap-2", !onSelect && results && "gap-4")}
      role="group"
    >
      {rows}
    </div>
  );
};

/** Check all questions before enabling the one ballot action. */
export const ballotReady = (
  poll: ForumPollQuestion & Pick<ForumPollDescriptor, "additionalQuestions">,
  selected: number[],
): boolean => {
  const remaining = new Set(selected);
  return (
    [poll, ...(poll.additionalQuestions ?? [])].every(group => {
      const count = group.options.filter(option =>
        remaining.delete(option.id),
      ).length;
      return count > 0 && count <= group.maxChoices;
    }) && remaining.size === 0
  );
};

/** Keep independent radio groups and per-question limits on one atomic ballot. */
export const BallotChoices = ({
  poll,
  selected,
  onSelect,
  ...props
}: Omit<React.ComponentProps<typeof QuestionChoices>, "poll"> & {
  poll: ForumPollQuestion & Pick<ForumPollDescriptor, "additionalQuestions">;
}) => {
  const t = useTranslations("@vitnode/forum.polls");
  if (!poll.additionalQuestions?.length)
    return (
      <QuestionChoices
        {...props}
        poll={poll}
        selected={selected}
        onSelect={onSelect}
      />
    );
  return [poll, ...poll.additionalQuestions].map((group, i) => {
    const ids = new Set(group.options.map(option => option.id));
    const picked = selected.filter(id => ids.has(id));
    return (
      <fieldset
        key={group.options[0]?.id}
        className="flex min-w-0 flex-col gap-2 border-t pt-3"
      >
        <legend className="float-start flex w-full flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span className="font-semibold wrap-anywhere">
            {i + 1}. {group.question}
          </span>
          {onSelect ? (
            <span className="text-muted-foreground text-sm">
              {group.mode === "single"
                ? t("rules.single")
                : t("rules.multiple", { count: group.maxChoices })}
            </span>
          ) : null}
        </legend>
        <QuestionChoices
          {...props}
          poll={group}
          selected={picked}
          onSelect={
            onSelect
              ? next =>
                  onSelect([...selected.filter(id => !ids.has(id)), ...next])
              : undefined
          }
        />
      </fieldset>
    );
  });
};
