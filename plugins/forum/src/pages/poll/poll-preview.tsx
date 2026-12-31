import {
  ArrowCounterClockwiseIcon,
  CheckCircleIcon,
} from "@phosphor-icons/react/ssr";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { Button } from "@vitnode/core/components/ui/button";
import React from "react";
import { useTranslations } from "use-intl";

import { FORUM_POLL_LIMITS } from "@/polls/contract";

import type { PollDraft } from "./poll-draft";

import { BallotChoices, ballotReady } from "./ballot-choices";
import { pollInputOf } from "./poll-draft";
import { PollRules } from "./poll-rules";

/** A local test ballot. Preview positions never reference saved choices or send votes. */
export const PollPreview = ({ draft }: { draft: PollDraft }) => {
  const t = useTranslations("@vitnode/forum.polls");
  const [selected, select] = React.useState<number[]>([]);
  const [voted, setVoted] = React.useState(false);
  const hidden = draft.results === "after_close";
  const maxChoices = draft.mode === "single" ? 1 : draft.maxChoices;
  const questionOf = (
    item: Pick<
      PollDraft,
      "question" | "mode" | "maxChoices" | "options" | "optional"
    >,
    group: number,
  ) => ({
    optional: item.optional,
    question: item.question.trim() || t("editor.question.placeholder"),
    mode: item.mode,
    maxChoices: item.mode === "single" ? 1 : item.maxChoices,
    options: item.options.map((option, index) => ({
      id: group * FORUM_POLL_LIMITS.optionsMax + index + 1,
      label:
        option.label.trim() ||
        t("editor.options.placeholder", { index: index + 1 }),
    })),
  });
  const poll = {
    ...questionOf(draft, 0),
    additionalQuestions: draft.additionalQuestions?.map((extra, i) =>
      questionOf(extra, i + 1),
    ),
  };
  const options = [poll, ...(poll.additionalQuestions ?? [])].flatMap(
    item => item.options,
  );
  const results =
    voted && !hidden
      ? {
          voters: 1,
          selections: selected.length,
          options: options.map(({ id }) => ({
            id,
            votes: selected.includes(id) ? 1 : 0,
          })),
        }
      : null;
  const action = voted ? "retry" : "test";
  return (
    <section
      aria-label={t("title")}
      className="bg-card text-card-foreground ring-foreground/10 @container flex min-w-0 flex-col gap-4 rounded-xl p-4 ring-1"
    >
      {draft.title?.trim() ? (
        <p className="font-semibold wrap-anywhere">{draft.title}</p>
      ) : null}
      {draft.description?.trim() ? (
        <p className="text-sm wrap-anywhere whitespace-pre-line">
          {draft.description}
        </p>
      ) : null}
      <h3 className="text-foreground text-lg font-semibold text-balance wrap-anywhere">
        {poll.additionalQuestions?.length
          ? t("questions", { count: 1 + poll.additionalQuestions.length })
          : poll.question}
      </h3>
      <PollRules
        allowVoteChange={draft.allowVoteChange}
        closesAt={pollInputOf(draft).closesAt}
        maxChoices={maxChoices}
        multiQuestion={!!poll.additionalQuestions?.length}
        mode={draft.mode}
        results={draft.results}
      />
      <BallotChoices
        ballotIds={voted ? selected : undefined}
        onSelect={voted ? undefined : select}
        pending={false}
        poll={poll}
        results={results}
        reveal={voted}
        selected={selected}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className="text-muted-foreground text-sm leading-relaxed"
          role="status"
        >
          {t(
            voted
              ? hidden
                ? "editor.preview.hidden"
                : "editor.preview.voted"
              : "editor.preview.note",
          )}
        </span>
        <Button
          disabled={!ballotReady(poll, selected)}
          onClick={() => {
            if (voted) select([]);
            setVoted(!voted);
          }}
          type="button"
        >
          <ActionSwapIcon value={action}>
            {voted ? (
              <ArrowCounterClockwiseIcon aria-hidden />
            ) : (
              <CheckCircleIcon aria-hidden weight="duotone" />
            )}
          </ActionSwapIcon>
          <ActionSwapText value={action}>
            {t(`editor.preview.${action}`)}
          </ActionSwapText>
        </Button>
      </div>
    </section>
  );
};
