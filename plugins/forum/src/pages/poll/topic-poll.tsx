import {
  ArrowsClockwiseIcon,
  ChartBarHorizontalIcon,
  CheckCircleIcon,
  ClockIcon,
  EyeSlashIcon,
  LockSimpleIcon,
  PauseCircleIcon,
  ProhibitIcon,
  SignInIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CONTENT_REFRESH_DEBOUNCE_MS,
  CONTENT_REFRESH_MAX_WAIT_MS,
} from "@vitnode/api/content/live/refresh";
import { Alert, AlertDescription } from "@vitnode/core/components/ui/alert";
import { AutoHeight } from "@vitnode/core/components/ui/auto-height";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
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
import { lineIcon } from "@vitnode/core/lib/line-icon";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { useContentLiveRefresh } from "@vitnode/core/tanstack/content";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { HrefLink } from "@vitnode/core/tanstack/link";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";

import type {
  ForumPollDescriptor,
  ForumPollErrorCode,
  ForumPollState,
  ForumPollViewer,
} from "@/polls/contract";

import { commentRef } from "@/content/refs";
import { manifest } from "@/manifest.gen";
import {
  pollLeaders,
  readForumPollError,
  zodForumPollState,
} from "@/polls/contract";
import { FORUM_POLL_LIVE_KEY } from "@/polls/read-contract";

import { BallotChoices } from "./ballot-choices";
import { forumPollKeys, pollViewerQueryOptions } from "./poll-queries";
import { PollPendingRows, TopicPollFrame } from "./topic-poll-pending";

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

const BLOCK_ICONS = {
  already_voted: CheckCircleIcon,
  closed: LockSimpleIcon,
  no_permission: ProhibitIcon,
  not_published: EyeSlashIcon,
  sign_in: lineIcon(SignInIcon),
  topic_closed: PauseCircleIcon,
} as const;

/** The voting rules while the member fills a ballot, otherwise the totals they may see; and the deadline. */
const PollSummary = ({
  poll,
  voting,
  viewer,
}: {
  poll: ForumPollDescriptor;
  viewer: ForumPollViewer;
  voting: boolean;
}) => {
  const t = useTranslations("@vitnode/forum.polls");
  const format = useFormatter();
  const results = viewer.results;
  const deadline = poll.closedAt ?? poll.closesAt;
  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-sm leading-5 @sm:gap-x-3">
      {voting ? (
        <>
          <span>
            {poll.mode === "single"
              ? t("rules.single")
              : t("rules.multiple", { count: poll.maxChoices })}
          </span>
          <span aria-hidden className="@max-2xs:hidden">
            ·
          </span>
          <span>
            {t(
              poll.allowVoteChange
                ? "rules.change_allowed"
                : "rules.change_final",
            )}
          </span>
        </>
      ) : results ? (
        <>
          <span className="inline-flex items-center gap-1">
            <SlidingNumber
              className="text-foreground font-medium"
              value={results.voters}
            />
            {t("results.voters", { count: results.voters })}
          </span>
          {poll.mode === "multiple" ? (
            <span className="inline-flex items-center gap-1">
              <SlidingNumber
                className="text-foreground font-medium"
                value={results.selections}
              />
              {t("results.selections", { count: results.selections })}
            </span>
          ) : null}
          {pollLeaders(results.options).length > 1 ? (
            <span>{t("results.tie")}</span>
          ) : null}
        </>
      ) : viewer.ballot ? (
        <span>{t("results.your_vote")}</span>
      ) : null}
      {deadline ? (
        <span className="inline-flex min-w-0 items-center gap-1.5">
          {poll.closedAt ? (
            <LockSimpleIcon
              aria-hidden
              className="size-4 shrink-0"
              weight="duotone"
            />
          ) : (
            <ClockIcon
              aria-hidden
              className="size-4 shrink-0"
              weight="duotone"
            />
          )}
          {t(poll.closedAt ? "rules.closed" : "rules.closes", {
            date: format.dateTime(new Date(deadline), {
              dateStyle: "medium",
              timeStyle: "short",
            }),
          })}
        </span>
      ) : null}
    </div>
  );
};

/** Why the viewer cannot vote now, and what they can do about it. */
const PollBlockNote = ({
  block,
}: {
  block: NonNullable<ForumPollViewer["voteBlock"]>;
}) => {
  const t = useTranslations("@vitnode/forum.polls.state");
  const Icon = BLOCK_ICONS[block];

  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-2 text-sm leading-relaxed">
      <span className="flex items-center gap-1.5">
        <Icon aria-hidden className="size-4 shrink-0" weight="duotone" />
        {t(block)}
      </span>
      {block === "sign_in" ? (
        <HrefLink
          className={buttonVariants({ size: "sm", variant: "outline" })}
          href="/login"
        >
          <SignInIcon aria-hidden />
          {t("sign_in_action")}
        </HrefLink>
      ) : null}
    </div>
  );
};

/** The notes under the choices - hidden results, hints, why voting is blocked - beside the ballot's actions. */
const PollResponse = ({
  children,
  poll,
  viewer,
  voting,
}: {
  children: React.ReactNode;
  poll: ForumPollDescriptor;
  viewer: ForumPollViewer;
  voting: boolean;
}) => {
  const t = useTranslations("@vitnode/forum.polls");
  const until = viewer.resultsHiddenUntil;
  const block = viewer.voteBlock;
  const showBlock =
    block &&
    block !== "already_voted" &&
    !(block === "closed" && poll.closedAt);
  const empty = viewer.results?.voters === 0 && !voting;
  const multipleNote = viewer.results && poll.mode === "multiple";
  if (!voting && !until && !empty && !showBlock && !children && !multipleNote)
    return null;

  return (
    <div className="text-muted-foreground flex flex-wrap items-center justify-end gap-2 text-sm leading-relaxed @max-sm:flex-col @max-sm:items-stretch">
      <div className="flex min-w-0 flex-1 flex-col gap-1 empty:hidden">
        {until ? (
          <span className="flex items-center gap-1.5">
            <EyeSlashIcon
              aria-hidden
              className="size-4 shrink-0"
              weight="duotone"
            />
            {t(
              until === "vote"
                ? "results.hidden_until_vote"
                : "results.hidden_until_close",
            )}
          </span>
        ) : null}
        {viewer.results && voting ? (
          <span className="inline-flex items-center gap-1">
            <SlidingNumber
              className="text-foreground font-medium"
              value={viewer.results.voters}
            />
            {t("results.voters", { count: viewer.results.voters })}
          </span>
        ) : null}
        {empty ? <span>{t("results.empty")}</span> : null}
        {showBlock ? <PollBlockNote block={block} /> : null}
        {multipleNote ? (
          <span className="text-pretty">{t("results.multiple_note")}</span>
        ) : null}
      </div>
      {children}
    </div>
  );
};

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
  const [selected, setSelected] = React.useState<number[]>([]);
  const [changing, setChanging] = React.useState(false);
  const [announcement, setAnnouncement] = React.useState("");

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
  const closesAt = poll?.closedAt ? null : (poll?.closesAt ?? null);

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
      setChanging(false);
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

  if (!poll) return null;

  const viewer = state?.viewer ?? null;
  const manages =
    viewer !== null &&
    (viewer.canEdit ||
      viewer.canClose ||
      viewer.canModerate ||
      viewer.held ||
      viewer.proposal !== null);

  const showForm = !!viewer?.canVote && (viewer.ballot === null || changing);
  const changeVote =
    !showForm && viewer?.canVote && viewer.ballot ? (
      <Button
        className="pointer-coarse:min-h-11"
        onClick={() => {
          setSelected(viewer.ballot?.optionIds ?? []);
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
    body = (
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
            variant="outline"
          >
            <ArrowsClockwiseIcon aria-hidden />
            {t("load_error.retry")}
          </Button>
        </EmptyContent>
      </Empty>
    );
  } else if (viewer) {
    body = (
      <div className="-m-1">
        <AutoHeight>
          <form
            className="flex flex-col gap-3 p-1"
            onSubmit={event => {
              event.preventDefault();
              if (showForm && selected.length && !vote.isPending)
                vote.mutate(selected);
            }}
          >
            <BallotChoices
              ballotIds={viewer.ballot?.optionIds}
              onSelect={showForm ? setSelected : undefined}
              pending={vote.isPending}
              poll={poll}
              results={viewer.results}
              reveal={vote.isSuccess && !showForm}
              selected={selected}
            />
            <PollResponse poll={poll} viewer={viewer} voting={showForm}>
              {showForm ? (
                <div className="flex items-center justify-end gap-2 @max-sm:w-full @max-sm:*:flex-1">
                  {changing ? (
                    <Button
                      disabled={vote.isPending}
                      onClick={() => setChanging(false)}
                      type="button"
                      variant="ghost"
                    >
                      {t("vote.cancel")}
                    </Button>
                  ) : null}
                  <Button
                    className="min-w-28 pointer-coarse:min-h-11"
                    disabled={selected.length === 0}
                    isLoading={vote.isPending}
                    type="submit"
                  >
                    <CheckCircleIcon aria-hidden weight="duotone" />
                    {changing ? t("vote.save") : t("vote.submit")}
                  </Button>
                </div>
              ) : manages ? null : (
                changeVote
              )}
            </PollResponse>
          </form>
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
          {showForm && poll.mode === "multiple" ? (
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
      question={poll.question}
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
