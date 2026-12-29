import {
  keepPreviousData,
  queryOptions,
  useQuery,
} from "@tanstack/react-query";
import { fetcher } from "@vitnode/core/tanstack/fetcher";

import { TOPIC_STAFF_MAX_AUTHORS } from "@/content/topic-staff";
import { manifest } from "@/manifest.gen";

import type { ForumPerson } from "./forum-data";

import { forumQueryKeys, TOPIC_STALE_TIME } from "./forum-queries";

type Reply = null | undefined | { author: ForumPerson };

/**
 * Which authors of the loaded replies are staff. The same for every reader, so
 * the topic page's loader warms it and the **Staff** badge is in the first HTML.
 */
export const topicStaffQueryOptions = (
  topicId: number,
  replies: readonly Reply[],
  read = fetcher,
) => {
  const authorIds = [
    ...new Set(replies.flatMap(reply => reply?.author?.id ?? [])),
  ].sort((a, b) => a - b);

  return queryOptions({
    enabled: authorIds.length > 0,
    queryFn: async () => {
      const chunks = Array.from(
        { length: Math.ceil(authorIds.length / TOPIC_STAFF_MAX_AUTHORS) },
        (_, index) =>
          authorIds.slice(
            index * TOPIC_STAFF_MAX_AUTHORS,
            (index + 1) * TOPIC_STAFF_MAX_AUTHORS,
          ),
      );
      const ids = await Promise.all(
        chunks.map(async chunk => {
          const res = await read({
            plugin: manifest.id,
            method: "get",
            module: "forum",
            path: "/topics/{id}/staff",
            args: {
              params: { id: topicId },
              query: { authors: chunk.join(",") },
            },
          });
          if (res.status !== 200) throw new Error("Loading the staff failed.");

          return (await res.json()).ids;
        }),
      );

      return ids.flat();
    },
    queryKey: forumQueryKeys.topicStaff(topicId, authorIds),
    staleTime: TOPIC_STALE_TIME,
  });
};

/**
 * Whether a reply's author is staff, for the replies loaded so far. After a
 * failure (`isError`) some badges can be missing: say so and offer `retry`.
 */
export const useTopicStaff = (
  topicId: number,
  replies: readonly Reply[],
  read = fetcher,
) => {
  const { data, isError, isFetching, refetch } = useQuery({
    ...topicStaffQueryOptions(topicId, replies, read),
    // A new author keeps the badges already shown.
    placeholderData: keepPreviousData,
  });

  return {
    isError,
    isRetrying: isError && isFetching,
    isStaff: (person: ForumPerson) =>
      person !== null && data?.includes(person.id) === true,
    retry: () => {
      void refetch();
    },
  };
};
