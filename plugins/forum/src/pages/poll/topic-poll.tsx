import {
  ArrowsClockwiseIcon,
  ChartBarHorizontalIcon,
  DownloadIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import { Alert, AlertDescription } from "@vitnode/core/components/ui/alert";
import { Button } from "@vitnode/core/components/ui/button";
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
import React from "react";
import { useTranslations } from "use-intl";

import type {
  ForumPollDescriptor,
  ForumPollResultsData,
  ForumPollState,
  ForumPollViewer,
} from "@/polls/contract";

import { pollCsv } from "@/polls/presentation";
import { closedPollViewer } from "@/polls/read-contract";

import type * as PollManageModule from "./poll-manage";

import { hasPollControls, loadPollManage } from "./lazy-topic-poll";
import { forumPollKeys } from "./poll-queries";
import {
  type Ballot,
  BallotForm,
  ChangeVoteButton,
  useBallot,
} from "./topic-poll-ballot";
import { PollPendingRows, TopicPollFrame } from "./topic-poll-pending";
import { PollSummary } from "./topic-poll-response";
import { useTopicPollState } from "./use-topic-poll-state";

type PollManageProps = React.ComponentProps<typeof PollManageModule.default>;

interface RetryProps {
  isRetrying: boolean;
  onRetry: () => void;
}

/** The poll could not be loaded at all. */
const PollLoadError = ({ isRetrying, onRetry }: RetryProps) => {
  const t = useTranslations("@vitnode/forum.polls");

  return (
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
          isLoading={isRetrying}
          onClick={onRetry}
          type="button"
          variant="outline"
        >
          <ArrowsClockwiseIcon aria-hidden />
          {t("load_error.retry")}
        </Button>
      </EmptyContent>
    </Empty>
  );
};

/** The poll on screen could not be read again. */
const PollRefreshError = ({ isRetrying, onRetry }: RetryProps) => {
  const t = useTranslations("@vitnode/forum.polls");

  return (
    <Alert variant="warning">
      <AlertDescription>
        {t("refresh_error")}
        <Button
          isLoading={isRetrying}
          onClick={onRetry}
          size="sm"
          variant="outline"
        >
          <ArrowsClockwiseIcon aria-hidden />
          {t("load_error.retry")}
        </Button>
      </AlertDescription>
    </Alert>
  );
};

/** How many choices are picked of the most a ballot takes. */
const PickedCount = ({ count, max }: { count: number; max: number }) => {
  const t = useTranslations("@vitnode/forum.polls");

  return (
    <span className="text-muted-foreground" role="status">
      {t.rich("vote.selected", {
        count: max,
        n: () => (
          <SlidingNumber
            className="text-foreground font-semibold"
            value={count}
          />
        ),
      })}
      {count === max ? (
        <span className="sr-only"> {t("vote.limit")}</span>
      ) : null}
    </span>
  );
};

/** The poll's label, and the picked choices while a ballot takes several. */
const PollHeading = ({
  ballot: { selected, showForm },
  poll,
}: {
  ballot: Ballot;
  poll: ForumPollDescriptor;
}) => {
  const t = useTranslations("@vitnode/forum.polls");

  return (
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
      !poll.ranked &&
      !poll.additionalQuestions?.length &&
      poll.mode === "multiple" ? (
        <PickedCount count={selected.length} max={poll.maxChoices} />
      ) : null}
    </>
  );
};

/** Downloads the totals on screen as a spreadsheet. */
const ExportResultsButton = ({
  poll,
  results,
}: {
  poll: ForumPollDescriptor;
  results: ForumPollResultsData;
}) => {
  const t = useTranslations("@vitnode/forum.polls");

  return (
    <Button
      className="self-start"
      onClick={() => {
        const blob = new Blob(["\uFEFF", pollCsv(poll, results)], {
          type: "text/csv;charset=utf-8",
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `poll-${poll.id}.csv`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }}
      size="sm"
      type="button"
      variant="ghost"
    >
      <DownloadIcon aria-hidden weight="duotone" />
      {t("results.export_csv")}
    </Button>
  );
};

/** The choices: their place while the ballot loads, then the ballot or its error. */
const PollBody = ({
  action,
  ballot,
  isPending,
  poll,
  retry,
  viewer,
}: {
  action: React.ReactNode;
  ballot: Ballot;
  isPending: boolean;
  poll: ForumPollDescriptor;
  retry: RetryProps;
  viewer: ForumPollViewer | null;
}) => {
  if (!viewer && isPending) return <PollPendingRows poll={poll} />;
  // A failed refresh keeps the ballot, and a closed poll its totals.
  if (!viewer) return <PollLoadError {...retry} />;

  return (
    <>
      <BallotForm action={action} ballot={ballot} poll={poll} viewer={viewer} />
      {viewer.results ? (
        <ExportResultsButton poll={poll} results={viewer.results} />
      ) : null}
    </>
  );
};

const PollManage = (props: PollManageProps) => {
  const { default: Manage } = React.use(loadPollManage());

  return <Manage {...props} />;
};

/** Manage poll. What it changes shows at once, here and in the topic's page. */
const PollControls = ({
  action,
  allowResultsBeforeVote,
  queryKey,
  state,
  topicId,
}: {
  action: React.ReactNode;
  allowResultsBeforeVote: boolean;
  queryKey: ReturnType<typeof useTopicPollState>["queryKey"];
  state: ForumPollState;
  topicId: number;
}) => {
  const queryClient = useQueryClient();

  return (
    <React.Suspense fallback={<Skeleton className="h-10 w-32" />}>
      <PollManage
        action={action}
        allowResultsBeforeVote={allowResultsBeforeVote}
        onChange={(next: ForumPollState | null) => {
          queryClient.setQueryData(queryKey, next);
          void queryClient.invalidateQueries({
            queryKey: forumPollKeys.descriptor(topicId),
          });
        }}
        state={state}
        topicId={topicId}
      />
    </React.Suspense>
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
  const pollState = useTopicPollState({ initial, topicId });
  const ballot = useBallot({ ...pollState, topicId });
  const { poll, query, queryKey } = pollState;
  const state = query.data;
  const retry: RetryProps = {
    isRetrying: query.isFetching,
    onRetry: () => {
      void query.refetch();
    },
  };
  if (!poll) {
    // A retry without data resets the error; the count keeps the retry button.
    return state === undefined && query.errorUpdateCount > 0 ? (
      <PollLoadError {...retry} />
    ) : null;
  }

  // Until the viewer's own state lands, a closed poll shows what anyone sees.
  const viewer =
    state === undefined ? closedPollViewer(poll) : (state?.viewer ?? null);
  const manages = viewer !== null && hasPollControls(viewer);
  const changeVote = ballot.canChange ? (
    <ChangeVoteButton onClick={ballot.startChange} />
  ) : null;

  return (
    <TopicPollFrame
      heading={<PollHeading ballot={ballot} poll={poll} />}
      poll={poll}
      summary={
        viewer ? (
          <PollSummary poll={poll} viewer={viewer} voting={ballot.showForm} />
        ) : query.isPending ? (
          <Skeleton className="h-5 w-48 max-w-full" />
        ) : null
      }
    >
      {query.isError && viewer ? <PollRefreshError {...retry} /> : null}
      <PollBody
        action={manages ? null : changeVote}
        ballot={ballot}
        isPending={query.isPending}
        poll={poll}
        retry={retry}
        viewer={viewer}
      />
      {/* Announces a saved vote once; the toast is not read by every reader. */}
      <p aria-live="polite" className="sr-only" role="status">
        {ballot.announcement}
      </p>
      {manages && state ? (
        <PollControls
          action={changeVote}
          allowResultsBeforeVote={allowResultsBeforeVote}
          queryKey={queryKey}
          state={state}
          topicId={topicId}
        />
      ) : null}
    </TopicPollFrame>
  );
};

export default TopicPoll;
