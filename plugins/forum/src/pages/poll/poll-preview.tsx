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

import { FORUM_POLL_LIMITS, pollQuestions } from "@/polls/contract";

import type { PollDraft } from "./poll-draft";

import { BallotChoices, ballotReady } from "./ballot-choices";
import { draftQuestions, pollInputOf } from "./poll-draft";
import { PollRules } from "./poll-rules";

/** The draft as a poll with made-up choice IDs, and a placeholder for each empty text. */
const usePreviewPoll = (draft: PollDraft) => {
  const t = useTranslations("@vitnode/forum.polls.editor");
  const [first, ...additionalQuestions] = draftQuestions(draft).map(
    ({ maxChoices, mode, optional, options, question }, group) => ({
      maxChoices: mode === "single" ? 1 : maxChoices,
      mode,
      optional,
      options: options.map((option, index) => ({
        id: group * FORUM_POLL_LIMITS.optionsMax + index + 1,
        label:
          option.label.trim() || t("options.placeholder", { index: index + 1 }),
      })),
      question: question.trim() || t("question.placeholder"),
    }),
  );

  return {
    ...first,
    additionalQuestions,
    maxChoices: draft.ranked ? draft.options.length : first.maxChoices,
    ranked: draft.ranked,
  };
};

/** The totals of a poll with this one ballot in it. */
const oneBallotResults = (
  poll: ReturnType<typeof usePreviewPoll>,
  ballot: number[],
) => ({
  options: pollQuestions(poll)
    .flatMap(({ options }) => options)
    .map(({ id }) => {
      const place = ballot.indexOf(id);

      return {
        id,
        points: poll.ranked ? ballot.length - place : undefined,
        votes: place === -1 ? 0 : 1,
      };
    }),
  selections: ballot.length,
  voters: 1,
});

/** What a reader sees above the choices. */
const PreviewHeader = ({
  draft,
  poll,
}: {
  draft: PollDraft;
  poll: ReturnType<typeof usePreviewPoll>;
}) => {
  const t = useTranslations("@vitnode/forum.polls");
  const many = poll.additionalQuestions.length > 0;

  return (
    <>
      {draft.title?.trim() ? (
        <p className="font-semibold wrap-anywhere">{draft.title}</p>
      ) : null}
      {draft.description?.trim() ? (
        <p className="text-sm wrap-anywhere whitespace-pre-line">
          {draft.description}
        </p>
      ) : null}
      <h3 className="text-foreground text-lg font-semibold text-balance wrap-anywhere">
        {many
          ? t("questions", { count: 1 + poll.additionalQuestions.length })
          : poll.question}
      </h3>
      <PollRules
        allowVoteChange={draft.allowVoteChange}
        closesAt={pollInputOf(draft).closesAt}
        maxChoices={poll.maxChoices}
        mode={draft.mode}
        perQuestion={many || draft.ranked}
        results={draft.results}
      />
      {draft.ranked ? <p>{t("rules.ranked")}</p> : null}
      {draft.publicVotes ? <p>{t("rules.public_votes")}</p> : null}
    </>
  );
};

/** A local test ballot. Preview positions never reference saved choices or send votes. */
export const PollPreview = ({ draft }: { draft: PollDraft }) => {
  const t = useTranslations("@vitnode/forum.polls");
  const [picked, select] = React.useState<number[]>([]);
  const [voted, setVoted] = React.useState(false);
  const poll = usePreviewPoll(draft);
  const selected =
    draft.ranked && picked.length !== poll.options.length
      ? poll.options.map(option => option.id)
      : picked;
  const hidden = draft.results === "after_close";
  const action = voted ? "retry" : "test";
  return (
    <section
      aria-label={t("title")}
      className="bg-card text-card-foreground ring-foreground/10 @container flex min-w-0 flex-col gap-4 rounded-xl p-4 ring-1"
    >
      <PreviewHeader draft={draft} poll={poll} />
      <BallotChoices
        ballotIds={voted ? selected : undefined}
        onSelect={voted ? undefined : select}
        pending={false}
        poll={poll}
        results={voted && !hidden ? oneBallotResults(poll, selected) : null}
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
