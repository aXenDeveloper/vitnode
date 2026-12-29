import type { QueryClient } from "@tanstack/react-query";

import { contentTagLimitQueryOptions } from "@vitnode/core/components/tags/tags-query";

import { topicRef } from "@/content/refs";
import { TOPIC_TAGS_MAX } from "@/content/tags";

/**
 * How many tags the topic form lets through. The server checks every save, so
 * this is only a hint: when it can't be loaded, for example from an older API,
 * the form uses the default instead of not opening at all.
 */
export const loadTopicTagsMax = async (
  queryClient: QueryClient,
): Promise<number> =>
  await queryClient
    .query(contentTagLimitQueryOptions(topicRef.id))
    .catch(() => TOPIC_TAGS_MAX);
