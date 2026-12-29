import type { QueryClient } from "@tanstack/react-query";

import {
  queryContentPermissions,
  useContentPermissions,
} from "@vitnode/core/tanstack/content";
import { fetcher } from "@vitnode/core/tanstack/fetcher";

import { manifest } from "@/manifest.gen";

const topicPermissions = (read = fetcher) => ({
  queryKey: [manifest.id, "topic"],
  fetch: async (request: number[]) => {
    const res = await read({
      plugin: manifest.id,
      method: "get",
      module: "content/topics",
      path: "/permissions",
      args: { query: { ids: request.join(",") } },
    });
    if (res.status !== 200) throw new Error("Loading permissions failed.");

    return await res.json();
  },
});

/** What the visitor may do with each topic on screen: `canEdit`, `canMove`, `canReport`. */
export const useTopicPermissions = (ids: readonly number[]) =>
  useContentPermissions({ ...topicPermissions(), ids });

/** Warms `useTopicPermissions` from a loader, so the server renders them. */
export const queryTopicPermissions = async (
  queryClient: QueryClient,
  ids: readonly number[],
  read = fetcher,
) => {
  await queryContentPermissions(queryClient, {
    ...topicPermissions(read),
    ids,
  });
};
