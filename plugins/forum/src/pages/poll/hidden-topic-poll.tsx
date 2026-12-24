import { useQuery } from "@tanstack/react-query";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import React from "react";

import { mayHaveHiddenPoll, pollViewerQueryOptions } from "./poll-queries";
import { TopicPollPending } from "./topic-poll-pending";

const TopicPoll = React.lazy(async () => await import("./topic-poll"));

/**
 * A poll readers don't see - hidden by a moderator, or held because its
 * deadline passed - for the author and moderators who can bring it back.
 * Shows nothing, and asks nothing, for anyone else.
 */
export const HiddenTopicPoll = ({
  allowResultsBeforeVote,
  authorId,
  topicId,
}: {
  allowResultsBeforeVote: boolean;
  authorId: null | number;
  topicId: number;
}) => {
  const user = useSessionQuery().data?.user;
  const { data } = useQuery({
    ...pollViewerQueryOptions(topicId, user?.id ?? null),
    enabled: mayHaveHiddenPoll(user, authorId),
  });
  if (!data?.poll) return null;

  return (
    <React.Suspense fallback={<TopicPollPending poll={data.poll} />}>
      <TopicPoll
        allowResultsBeforeVote={allowResultsBeforeVote}
        initial={null}
        topicId={topicId}
      />
    </React.Suspense>
  );
};
