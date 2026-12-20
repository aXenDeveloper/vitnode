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

import type { PollDraft } from "./poll-draft";

import { BallotChoices } from "./ballot-choices";
import { PollRules } from "./poll-rules";

/** A local test ballot. Preview positions never reference saved choices or send votes. */
export const PollPreview = ({ draft }: { draft: PollDraft }) => {
  const t = useTranslations("@vitnode/forum.polls");
  const [selected, select] = React.useState<number[]>([]);
  const [voted, setVoted] = React.useState(false);
  const hidden = draft.results === "after_close";
  const maxChoices = draft.mode === "single" ? 1 : draft.maxChoices;
  const options = draft.options.map((option, index) => ({
    id: index + 1,
    label:
      option.label.trim() ||
      t("editor.options.placeholder", { index: index + 1 }),
  }));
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
      <h3 className="text-foreground text-lg font-semibold text-balance wrap-anywhere">
        {draft.question.trim() || t("editor.question.placeholder")}
      </h3>
      <PollRules
        allowVoteChange={draft.allowVoteChange}
        closesAt={
          draft.hasDeadline && draft.closesAt
            ? new Date(draft.closesAt).toISOString()
            : null
        }
        maxChoices={maxChoices}
        mode={draft.mode}
        results={draft.results}
      />
      <BallotChoices
        ballotIds={voted ? selected : undefined}
        onSelect={voted ? undefined : select}
        pending={false}
        poll={{ mode: draft.mode, maxChoices, options }}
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
          disabled={!selected.length}
          onClick={() => {
            if (voted) select([]);
            setVoted(!voted);
          }}
          type="button"
        >
          <ActionSwapIcon value={action}>
            {voted ? (
              <ArrowCounterClockwiseIcon aria-hidden weight="duotone" />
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
