import type React from "react";

import { arrayMove } from "@dnd-kit/sortable";
import { ArrowDownIcon, ArrowUpIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { Poll } from "@vitnode/core/components/ui/poll";
import { useTranslations } from "use-intl";

import type {
  ForumPollDescriptor,
  ForumPollQuestion,
  ForumPollViewer,
} from "@/polls/read-contract";

import { pollQuestions } from "@/polls/read-contract";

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
  poll: Pick<ForumPollDescriptor, "maxChoices" | "options">;
  results: ForumPollViewer["results"];
  reveal: boolean;
  selected: number[];
}) => {
  const t = useTranslations("@vitnode/forum.polls");
  return (
    <Poll
      aria-label={t(onSelect ? "vote.legend" : "results.label")}
      disabled={pending}
      labels={{
        votes: count => t("results.votes", { count }),
        yourChoice: t("results.yours"),
      }}
      maxChoices={poll.maxChoices}
      onValueChange={onSelect}
      options={poll.options}
      results={results}
      reveal={reveal}
      value={onSelect ? selected : (ballotIds ?? [])}
    />
  );
};

/** Check all questions before enabling the one ballot action. */
export const ballotReady = (
  poll: ForumPollQuestion & Pick<ForumPollDescriptor, "additionalQuestions">,
  selected: number[],
): boolean => {
  const remaining = new Set(selected);
  return (
    pollQuestions(poll).every(group => {
      const count = group.options.filter(option =>
        remaining.delete(option.id),
      ).length;
      return (count > 0 || !!group.optional) && count <= group.maxChoices;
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
  poll: ForumPollQuestion &
    Pick<ForumPollDescriptor, "additionalQuestions" | "ranked">;
}) => {
  const t = useTranslations("@vitnode/forum.polls");
  if (poll.ranked) {
    const ids = onSelect ? selected : (props.ballotIds ?? []);
    const scores = new Map(
      props.results?.options.map(row => [row.id, row.points ?? 0]),
    );
    const items = [...poll.options].sort((a, b) =>
      onSelect || !props.results
        ? ids.indexOf(a.id) - ids.indexOf(b.id)
        : (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0),
    );
    const move = (from: number, to: number) => {
      if (
        !props.pending &&
        from >= 0 &&
        from < items.length &&
        to >= 0 &&
        to < items.length
      ) {
        onSelect?.(
          arrayMove(
            items.map(option => option.id),
            from,
            to,
          ),
        );
      }
    };
    return (
      <ol className="flex flex-col gap-2">
        {items.map((item, index) => (
          <li
            key={item.id}
            className="flex items-center gap-2 rounded-lg border p-3"
            draggable={!!onSelect && !props.pending}
            onDragStart={event =>
              event.dataTransfer.setData("text/x-poll-rank", String(index))
            }
            onDragOver={event => event.preventDefault()}
            onDrop={event => {
              event.preventDefault();
              const source = event.dataTransfer.getData("text/x-poll-rank");
              if (source) move(Number(source), index);
            }}
          >
            <span className="text-muted-foreground">{index + 1}.</span>
            <span className="min-w-0 flex-1 wrap-anywhere">{item.label}</span>
            {props.results ? (
              <span>
                {t("results.points", { count: scores.get(item.id) ?? 0 })}
              </span>
            ) : null}
            {onSelect ? (
              <>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="outline"
                  aria-label={t("editor.options.up", { label: item.label })}
                  disabled={props.pending || !index}
                  onClick={() => move(index, index - 1)}
                >
                  <ArrowUpIcon aria-hidden />
                </Button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="outline"
                  aria-label={t("editor.options.down", { label: item.label })}
                  disabled={props.pending || index === items.length - 1}
                  onClick={() => move(index, index + 1)}
                >
                  <ArrowDownIcon aria-hidden />
                </Button>
              </>
            ) : null}
          </li>
        ))}
      </ol>
    );
  }
  if (!poll.additionalQuestions?.length)
    return (
      <QuestionChoices
        {...props}
        poll={poll}
        selected={selected}
        onSelect={onSelect}
      />
    );
  return pollQuestions(poll).map((group, i) => {
    const ids = new Set(group.options.map(option => option.id));
    const picked = selected.filter(id => ids.has(id));
    return (
      <fieldset
        key={group.options[0]?.id}
        className="flex min-w-0 flex-col gap-2 border-t pt-3"
      >
        <legend className="float-start flex w-full flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span className="font-semibold wrap-anywhere">
            {i + 1}. {group.question}{" "}
            {group.optional ? t("rules.optional") : null}
          </span>
          {onSelect ? (
            <span className="text-muted-foreground text-sm">
              {group.mode === "single"
                ? t("rules.single")
                : t("rules.multiple", { count: group.maxChoices })}
            </span>
          ) : null}
        </legend>
        {onSelect && group.optional && picked.length ? (
          <Button
            className="self-start"
            type="button"
            size="sm"
            variant="ghost"
            disabled={props.pending}
            onClick={() => onSelect(selected.filter(id => !ids.has(id)))}
          >
            {t("vote.skip")}
          </Button>
        ) : null}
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
