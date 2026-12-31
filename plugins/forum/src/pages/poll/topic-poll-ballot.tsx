import {
  ArrowsClockwiseIcon,
  CheckCircleIcon,
} from "@phosphor-icons/react/ssr";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AutoHeight } from "@vitnode/core/components/ui/auto-height";
import { Button } from "@vitnode/core/components/ui/button";
import { Checkbox } from "@vitnode/core/components/ui/checkbox";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type {
  ForumPollDescriptor,
  ForumPollErrorCode,
  ForumPollViewer,
} from "@/polls/contract";

import { manifest } from "@/manifest.gen";
import { readForumPollError, zodForumPollState } from "@/polls/contract";

import { ballotOrder } from "@/polls/presentation";

import type { useTopicPollState } from "./use-topic-poll-state";

import { BallotChoices, ballotReady } from "./ballot-choices";
import { PollResponse } from "./topic-poll-response";

/** A refused poll request, with the API's error code when it sent one. */
class PollRequestError extends Error {
  constructor(code: ForumPollErrorCode | null) {
    super(`The poll request was refused: ${code ?? "unknown"}.`);
    this.name = "PollRequestError";
    this.code = code;
  }

  readonly code: ForumPollErrorCode | null;
}

/**
 * The member's ballot: the choices they picked, whether the form or their
 * saved vote is shown, and sending it.
 */
export const useBallot = ({
  poll,
  query,
  queryKey,
  topicId,
  userId,
}: ReturnType<typeof useTopicPollState> & { topicId: number }) => {
  const t = useTranslations("@vitnode/forum.polls");
  const tErrors = useTranslations("@vitnode/forum.polls.errors");
  const queryClient = useQueryClient();
  const { data: state, refetch } = query;
  const [consent, setConsent] = React.useState<string | null>(null);
  const consentKey = [userId, poll?.id, poll?.version].join("/");
  const [picked, setPicked] = React.useState<number[]>([]);
  const [changing, setChanging] = React.useState(false);
  const [announcement, setAnnouncement] = React.useState("");
  const ballotRef = React.useRef<HTMLDivElement>(null);
  // Voting, changing a vote and cancelling remove the button that was pressed.
  const refocusBallot = React.useRef(false);

  const vote = useMutation({
    mutationFn: async (optionIds: number[]) => {
      if (!state?.poll) throw new Error("No poll.");
      const res = await fetcher({
        plugin: manifest.id,
        module: "forum",
        method: "put",
        path: "/topics/{id}/poll/vote",
        args: {
          params: { id: topicId },
          body: {
            expectedRevision: state.viewer?.ballot?.revision ?? 0,
            optionIds,
            publicVoteConsent: consent === consentKey,
            pollVersion: state.poll.version,
          },
        },
      });
      if (res.status === 200) {
        return zodForumPollState.parse(await res.json());
      }
      const error = await readForumPollError(res);
      throw new PollRequestError(error?.code ?? null);
    },
    onError: async error => {
      const code = error instanceof PollRequestError ? error.code : null;
      toast.error(t("vote.failed"), {
        description: code ? tErrors(code) : tErrors("unknown"),
      });
      await refetch();
    },
    onSuccess: async next => {
      // A read started before the vote must not restore the old ballot.
      await queryClient.cancelQueries({
        queryKey,
        exact: true,
      });
      queryClient.setQueryData(queryKey, next);
      refocusBallot.current = true;
      setChanging(false);
      setConsent(null);
      setPicked([]);
      const message = t("vote.saved");
      setAnnouncement(message);
      toast.success(message, {
        description:
          next.viewer?.results === null
            ? t("vote.saved_hidden")
            : t("vote.saved_desc"),
      });
    },
  });

  const viewer = state?.viewer ?? null;
  const showForm = !!viewer?.canVote && (viewer.ballot === null || changing);

  React.useEffect(() => {
    if (!refocusBallot.current) return;
    refocusBallot.current = false;
    // Focus the member moved elsewhere meanwhile stays there.
    if (document.activeElement === document.body) {
      ballotRef.current?.focus({ preventScroll: true });
    }
  }, [showForm]);

  const orderedPoll = poll ? ballotOrder(poll, userId) : null;
  const draft = new Set(picked);
  const ballot = orderedPoll;
  const positions = ballot?.options.map(option => option.id) ?? [];
  const selected = !poll ? [] : poll.ranked
    ? [
        ...picked.filter(id => positions.includes(id)),
        ...positions.filter(id => !draft.has(id)),
      ]
    : [poll, ...(poll.additionalQuestions ?? [])].flatMap(group =>
        group.options
          .filter(option => draft.has(option.id))
          .slice(0, group.maxChoices)
          .map(option => option.id),
      );

  const ready =
    !!poll && ballotReady(poll, selected) &&
    (!poll.publicVotes || consent === consentKey);

  return {
    announcement,
    orderedPoll,
    consent: consent === consentKey,
    setConsent: (checked: boolean) => setConsent(checked ? consentKey : null),
    ready,
    cancelChange: () => {
      refocusBallot.current = true;
      setChanging(false);
    },
    canChange: !showForm && !!viewer?.canVote && viewer.ballot !== null,
    changing,
    ref: ballotRef,
    select: setPicked,
    // An edit can remove a picked choice while the ballot is open.
    selected,
    showForm,
    startChange: () => {
      setPicked(viewer?.ballot?.optionIds ?? []);
      refocusBallot.current = true;
      setChanging(true);
    },
    vote,
  };
};

export type Ballot = ReturnType<typeof useBallot>;

/** Opens the member's saved vote for a change. */
export const ChangeVoteButton = ({ onClick }: { onClick: () => void }) => {
  const t = useTranslations("@vitnode/forum.polls");

  return (
    <Button
      className="pointer-coarse:min-h-11"
      onClick={onClick}
      size="sm"
      type="button"
      variant="outline"
    >
      <ArrowsClockwiseIcon aria-hidden />
      {t("vote.change")}
    </Button>
  );
};

/** Sends the ballot, or leaves a saved vote as it was. */
const BallotActions = ({
  ballot: { cancelChange, changing, selected, vote, ready },
}: {
  ballot: Ballot;
}) => {
  const t = useTranslations("@vitnode/forum.polls");

  return (
    <div className="flex items-center justify-end gap-2 @max-sm:w-full @max-sm:*:flex-1">
      {changing ? (
        <Button
          className="pointer-coarse:min-h-11"
          disabled={vote.isPending}
          onClick={cancelChange}
          type="button"
          variant="ghost"
        >
          {t("vote.cancel")}
        </Button>
      ) : null}
      <Button
        className="min-w-28 pointer-coarse:min-h-11"
        disabled={!ready}
        isLoading={vote.isPending}
        type="button"
        onClick={() => { if(ready && !vote.isPending) vote.mutate(selected); }}
      >
        <CheckCircleIcon aria-hidden weight="duotone" />
        {changing ? t("vote.save") : t("vote.submit")}
      </Button>
    </div>
  );
};

/** The choices as a form while the member may vote, otherwise with their totals. */
export const BallotForm = ({
  action,
  ballot,
  poll,
  viewer,
}: {
  /** Takes the place of the voting buttons once the member voted. */
  action: React.ReactNode;
  ballot: Ballot;
  poll: ForumPollDescriptor;
  viewer: ForumPollViewer;
}) => {
  const { select, selected, showForm, vote } = ballot;
  const t = useTranslations("@vitnode/forum.polls");

  return (
    <div className="-m-1">
      <AutoHeight>
        <div
          className="flex flex-col gap-3 p-1 outline-none"
          ref={ballot.ref}
          tabIndex={-1}
        >
          <BallotChoices
            ballotIds={viewer.ballot?.optionIds}
            onSelect={showForm ? select : undefined}
            pending={vote.isPending}
            poll={ballot.orderedPoll ?? poll}
            results={viewer.results}
            reveal={vote.isSuccess && !showForm}
            selected={selected}
          />
            {poll.publicVotes && showForm ? (
              <label className="flex items-start gap-2 text-sm">
                <Checkbox
                  checked={ballot.consent}
                  onCheckedChange={checked =>
                    ballot.setConsent(checked === true)
                  }
                />
                {t("vote.consent")}
              </label>
            ) : null}
            {poll.publicVotes &&
            viewer.results &&
            viewer.publicChoices?.length ? (
              <details className="text-sm">
                <summary className="cursor-pointer font-medium">
                  {t("results.public_votes")}
                </summary>
                {[poll, ...(poll.additionalQuestions ?? [])].map(group => (
                  <div key={group.options[0].id} className="mt-2 wrap-anywhere">
                    <strong>{group.question}</strong>
                    {group.options.map(option => {
                      const names = viewer.publicChoices
                        ?.filter(row => row.optionId === option.id)
                        .map(row => row.name);
                      return names?.length ? (
                        <p key={option.id}>
                          {option.label} — {names.join(", ")}
                        </p>
                      ) : null;
                    })}
                  </div>
                ))}
              </details>
            ) : null}
          <PollResponse poll={poll} viewer={viewer} voting={showForm}>
            {showForm ? <BallotActions ballot={ballot} /> : action}
          </PollResponse>
        </div>
      </AutoHeight>
    </div>
  );
};
