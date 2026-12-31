import {
  ArrowsClockwiseIcon,
  ChartBarHorizontalIcon,
  CheckCircleIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CONTENT_REFRESH_DEBOUNCE_MS,
  CONTENT_REFRESH_MAX_WAIT_MS,
} from "@vitnode/api/content/live/refresh";
import { Alert, AlertDescription } from "@vitnode/core/components/ui/alert";
import { AutoHeight } from "@vitnode/core/components/ui/auto-height";
import { Button } from "@vitnode/core/components/ui/button";
import { Checkbox } from "@vitnode/core/components/ui/checkbox";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import { createCoalescer } from "@vitnode/core/lib/coalesce";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { useContentLiveRefresh } from "@vitnode/core/tanstack/content";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type {
  ForumPollDescriptor,
  ForumPollErrorCode,
  ForumPollState,
} from "@/polls/contract";

import { commentRef } from "@/content/refs";
import { manifest } from "@/manifest.gen";
import { readForumPollError, zodForumPollState } from "@/polls/contract";
import { ballotOrder, pollCsv } from "@/polls/presentation";
import { FORUM_POLL_LIVE_KEY } from "@/polls/read-contract";

import { BallotChoices, ballotReady } from "./ballot-choices";
import { forumPollKeys, pollViewerQueryOptions } from "./poll-queries";
import { PollPendingRows, TopicPollFrame } from "./topic-poll-pending";
import { PollResponse, PollSummary } from "./topic-poll-response";

/** A refused poll request, with the API's error code when it sent one. */
class PollRequestError extends Error {
  constructor(code: ForumPollErrorCode | null) {
    super(`The poll request was refused: ${code ?? "unknown"}.`);
    this.name = "PollRequestError";
    this.code = code;
  }

  readonly code: ForumPollErrorCode | null;
}

const PollManage = React.lazy(async () => import("./poll-manage"));

/**
 * A topic's poll: the rules, the ballot while the member may vote, and the
 * totals their rules allow. `initial` is the descriptor from the topic page's
 * loader - the same for every reader - so the choices render on the server;
 * the member's own state loads beside it and is kept per user. Open pages
 * read it again when the topic's thread room signals a poll change, and at
 * the deadline.
 */
const TopicPoll = ({
  allowResultsBeforeVote = true,
  initial,
  topicId,
}: {
  /** The forum's **Show results before voting**, for the Edit poll dialog. */
  allowResultsBeforeVote?: boolean;
  initial: ForumPollDescriptor | null;
  topicId: number;
}) => {
  const t = useTranslations("@vitnode/forum.polls");
  const tErrors = useTranslations("@vitnode/forum.polls.errors");
  const queryClient = useQueryClient();
  const session = useSessionQuery();
  const userId = session.data?.user?.id ?? null;
  const viewerOptions = pollViewerQueryOptions(topicId, userId);
  const query = useQuery({ ...viewerOptions, enabled: !session.isPending });
  const { refetch } = query;
  const [draftIds, setSelected] = React.useState<number[]>([]);
  const [consent, setConsent] = React.useState<string | null>(null);
  const [changing, setChanging] = React.useState(false);
  const [announcement, setAnnouncement] = React.useState("");
  const ballotRef = React.useRef<HTMLDivElement>(null);
  // Voting, changing a vote and cancelling remove the button that was pressed.
  const refocusBallot = React.useRef(false);

  // The socket never carries votes. Serialize bursts of hints into private reads.
  const refresh = React.useMemo(
    () =>
      createCoalescer({
        debounceMs: CONTENT_REFRESH_DEBOUNCE_MS,
        maxWaitMs: CONTENT_REFRESH_MAX_WAIT_MS,
        run: async () => {
          const options = pollViewerQueryOptions(topicId, userId);
          const filter = { queryKey: options.queryKey, exact: true };
          // A refetch during the first load would reuse the pre-signal request.
          if (
            queryClient.getQueryData(options.queryKey) === undefined &&
            queryClient.isFetching(filter)
          ) {
            await queryClient.query(options).catch(() => undefined);
          }
          await queryClient.invalidateQueries(filter);
        },
      }),
    [queryClient, topicId, userId],
  );
  React.useEffect(() => () => refresh.cancel(), [refresh]);
  useContentLiveRefresh(
    session.isPending
      ? null
      : { contentTypeId: commentRef.id, kind: "thread", rootId: topicId },
    {
      onDenied: refresh.flush,
      onSignal: signal => {
        if (
          signal.kind === "thread" ||
          (signal.kind === "extension" && signal.key === FORUM_POLL_LIVE_KEY)
        ) {
          refresh.schedule();
        }
      },
      onSubscribed: ({ reconnect }) => {
        if (reconnect) refresh.flush();
        else refresh.schedule();
      },
    },
  );

  const state = query.data;
  const poll = state === undefined ? initial : state?.poll;
  const closesAt =
    state?.viewer?.voteBlock === "scheduled" && poll?.opensAt
      ? poll.opensAt
      : poll?.closedAt
        ? null
        : (poll?.closesAt ?? null);

  // The deadline closes the poll on the server; read it again then, so the
  // ballot form gives way to the totals without a reload.
  React.useEffect(() => {
    if (!closesAt) return;
    const wait = Date.parse(closesAt) - Date.now();
    if (wait <= 0 || wait > 2 ** 31 - 1) return;
    const timer = setTimeout(() => {
      refresh.flush();
    }, wait + 500);

    return () => {
      clearTimeout(timer);
    };
  }, [closesAt, refresh]);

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
            pollVersion: state.poll.version,
            publicVoteConsent:
              !!state.poll.publicVotes &&
              consent === [userId, state.poll.id, state.poll.version].join("/"),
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
        queryKey: viewerOptions.queryKey,
        exact: true,
      });
      queryClient.setQueryData(viewerOptions.queryKey, next);
      refocusBallot.current = true;
      setChanging(false);
      setConsent(null);
      setSelected([]);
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

  const loadError = (
    <Empty className="border" role="alert">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <WarningCircleIcon aria-hidden weight="duotone" />
        </EmptyMedia>
        <EmptyTitle>{t("load_error.title")}</EmptyTitle>
        <EmptyDescription>{t("load_error.desc")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          isLoading={query.isFetching}
          onClick={() => {
            void refetch();
          }}
          type="button"
          variant="outline"
        >
          <ArrowsClockwiseIcon aria-hidden />
          {t("load_error.retry")}
        </Button>
      </EmptyContent>
    </Empty>
  );
  if (!poll) {
    // A retry without data resets the error; the count keeps the retry button.
    return state === undefined && query.errorUpdateCount > 0 ? loadError : null;
  }

  // A live edit can remove an option or an entire question before the first vote.
  // Render and submit the same ballot, constrained to the current option ids.
  const draft = new Set(draftIds);
  const ballot = ballotOrder(poll, userId);
  const positions = ballot.options.map(option => option.id);
  const selected = poll.ranked
    ? [
        ...draftIds.filter(id => positions.includes(id)),
        ...positions.filter(id => !draft.has(id)),
      ]
    : [poll, ...(poll.additionalQuestions ?? [])].flatMap(group =>
        group.options
          .filter(option => draft.has(option.id))
          .slice(0, group.maxChoices)
          .map(option => option.id),
      );
  const consentKey = [userId, poll.id, poll.version].join("/");
  const ready =
    ballotReady(poll, selected) &&
    (!poll.publicVotes || consent === consentKey);
  const manages =
    viewer !== null &&
    (viewer.canEdit ||
      viewer.canClose ||
      viewer.canModerate ||
      viewer.held ||
      viewer.proposal !== null);

  const changeVote =
    !showForm && viewer?.canVote && viewer.ballot ? (
      <Button
        className="pointer-coarse:min-h-11"
        onClick={() => {
          setSelected(viewer.ballot?.optionIds ?? []);
          refocusBallot.current = true;
          setChanging(true);
        }}
        size="sm"
        type="button"
        variant="outline"
      >
        <ArrowsClockwiseIcon aria-hidden />
        {t("vote.change")}
      </Button>
    ) : null;
  let body: React.ReactNode;
  if (query.isPending) {
    body = <PollPendingRows poll={poll} />;
  } else if (query.isError && !state) {
    body = loadError;
  } else if (viewer) {
    body = (
      <div className="-m-1">
        <AutoHeight>
          <div
            className="flex flex-col gap-3 p-1 outline-none"
            ref={ballotRef}
            tabIndex={-1}
          >
            <BallotChoices
              ballotIds={viewer.ballot?.optionIds}
              onSelect={showForm ? setSelected : undefined}
              pending={vote.isPending}
              poll={ballot}
              results={viewer.results}
              reveal={vote.isSuccess && !showForm}
              selected={selected}
            />
            {poll.publicVotes && showForm ? (
              <label className="flex items-start gap-2 text-sm">
                <Checkbox
                  checked={consent === consentKey}
                  onCheckedChange={checked =>
                    setConsent(checked ? consentKey : null)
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
              {showForm ? (
                <div className="flex items-center justify-end gap-2 @max-sm:w-full @max-sm:*:flex-1">
                  {changing ? (
                    <Button
                      className="pointer-coarse:min-h-11"
                      disabled={vote.isPending}
                      onClick={() => {
                        refocusBallot.current = true;
                        setChanging(false);
                      }}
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
                    onClick={() => {
                      if (showForm && ready && !vote.isPending)
                        vote.mutate(selected);
                    }}
                  >
                    <CheckCircleIcon aria-hidden weight="duotone" />
                    {changing ? t("vote.save") : t("vote.submit")}
                  </Button>
                </div>
              ) : manages ? null : (
                changeVote
              )}
            </PollResponse>
          </div>
        </AutoHeight>
      </div>
    );
  }
  return (
    <TopicPollFrame
      heading={
        <>
          <span
            aria-hidden
            className="bg-primary text-primary-foreground inline-flex h-7 items-center gap-1.5 rounded-md px-2 font-semibold"
          >
            <ChartBarHorizontalIcon
              aria-hidden
              className="size-4.5"
              weight="duotone"
            />
            {t("title")}
          </span>
          {showForm &&
          !poll.additionalQuestions?.length &&
          !poll.ranked &&
          poll.mode === "multiple" ? (
            <span className="text-muted-foreground" role="status">
              {t.rich("vote.selected", {
                count: poll.maxChoices,
                n: () => (
                  <SlidingNumber
                    className="text-foreground font-semibold"
                    value={selected.length}
                  />
                ),
              })}
              {selected.length === poll.maxChoices ? (
                <span className="sr-only"> {t("vote.limit")}</span>
              ) : null}
            </span>
          ) : null}
        </>
      }
      title={poll.title}
      description={poll.description}
      question={
        poll.additionalQuestions?.length
          ? t("questions", { count: 1 + poll.additionalQuestions.length })
          : poll.question
      }
      summary={
        viewer ? (
          <PollSummary poll={poll} viewer={viewer} voting={showForm} />
        ) : query.isPending ? (
          <Skeleton className="h-5 w-48 max-w-full" />
        ) : null
      }
    >
      {query.isRefetchError && state ? (
        <Alert variant="warning">
          <AlertDescription>
            {t("refresh_error")}
            <Button
              isLoading={query.isFetching}
              onClick={() => void refetch()}
              size="sm"
              variant="outline"
            >
              <ArrowsClockwiseIcon aria-hidden />
              {t("load_error.retry")}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      {body}
      {viewer?.results ? (
        <Button
          className="self-start"
          size="sm"
          type="button"
          variant="ghost"
          onClick={() => {
            if (!viewer.results) return;
            const blob = new Blob(["\uFEFF", pollCsv(poll, viewer.results)], {
              type: "text/csv;charset=utf-8",
            });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `poll-${poll.id}.csv`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}
        >
          {t("results.export_csv")}
        </Button>
      ) : null}
      {/* Announces a saved vote once; the toast is not read by every reader. */}
      <p aria-live="polite" className="sr-only" role="status">
        {announcement}
      </p>
      {manages && state ? (
        <React.Suspense fallback={<Skeleton className="h-10 w-32" />}>
          <PollManage
            action={changeVote}
            allowResultsBeforeVote={allowResultsBeforeVote}
            onChange={(next: ForumPollState | null) => {
              queryClient.setQueryData(viewerOptions.queryKey, next);
              void queryClient.invalidateQueries({
                queryKey: forumPollKeys.descriptor(topicId),
              });
            }}
            state={state}
            topicId={topicId}
          />
        </React.Suspense>
      ) : null}
    </TopicPollFrame>
  );
};

export default TopicPoll;
