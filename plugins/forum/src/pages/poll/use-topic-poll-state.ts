import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CONTENT_REFRESH_DEBOUNCE_MS,
  CONTENT_REFRESH_MAX_WAIT_MS,
} from "@vitnode/api/content/live/refresh";
import { createCoalescer } from "@vitnode/core/lib/coalesce";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { useContentLiveRefresh } from "@vitnode/core/tanstack/content";
import React from "react";

import type { ForumPollDescriptor } from "@/polls/contract";

import { commentRef } from "@/content/refs";
import { FORUM_POLL_LIVE_KEY } from "@/polls/read-contract";

import { pollViewerQueryOptions } from "./poll-queries";

/**
 * A topic's poll with the member's own state, kept per user. It's read again
 * when the topic's thread room signals a poll change, and when voting
 * opens or closes. `poll` is `initial` until the first read lands.
 */
export const useTopicPollState = ({
  initial,
  topicId,
}: {
  initial: ForumPollDescriptor | null;
  topicId: number;
}) => {
  const queryClient = useQueryClient();
  const session = useSessionQuery();
  const userId = session.data?.user?.id ?? null;
  const viewerOptions = pollViewerQueryOptions(topicId, userId);
  const query = useQuery({ ...viewerOptions, enabled: !session.isPending });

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
  const nextChangeAt =
    state?.viewer?.voteBlock === "scheduled" && poll?.opensAt
      ? poll.opensAt
      : poll?.closedAt
        ? null
        : (poll?.closesAt ?? null);

  // The server opens and closes the poll by its own clock; read it again then,
  // so the ballot form and the totals trade places without a reload.
  React.useEffect(() => {
    if (!nextChangeAt) return;
    const wait = Date.parse(nextChangeAt) - Date.now();
    if (wait <= 0 || wait > 2 ** 31 - 1) return;
    const timer = setTimeout(() => {
      refresh.flush();
    }, wait + 500);

    return () => {
      clearTimeout(timer);
    };
  }, [nextChangeAt, refresh]);

  return { poll, query, queryKey: viewerOptions.queryKey, userId };
};
