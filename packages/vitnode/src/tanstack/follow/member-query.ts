import type { QueryClient } from "@tanstack/react-query";

import { MEMBER_FOLLOW_CONTEXT_TYPE } from "@vitnode/api/lib/member-follows/limits";

import { PROFILE_QUERY_ROOT } from "@/views/profile/profile-query";

import { fetcher } from "../fetcher";
import { CONTENT_FOLLOW_QUERY_ROOT, type ContentFollowConfig } from "./query";

/** The query-key type of the members a member follows. */
export const MEMBER_FOLLOWING_LIST_TYPE = `${MEMBER_FOLLOW_CONTEXT_TYPE}.following`;

const OWN_MEMBER_FOLLOWS_QUERY_ROOT = [
  "vitnode",
  "own-member-follows",
] as const;

/** The viewer's **Members you follow** list in their notification settings. */
export const ownMemberFollowsQueryKey = (userId: number) =>
  [...OWN_MEMBER_FOLLOWS_QUERY_ROOT, userId] as const;

/**
 * Refreshes every list and count of followed members after the viewer follows
 * or unfollows someone. A list that is not on screen is dropped: queries don't
 * refetch on mount, so a list only marked stale would show again as it was.
 */
export const refreshMemberFollows = async (
  queryClient: QueryClient,
): Promise<void> => {
  const lists = [
    { queryKey: OWN_MEMBER_FOLLOWS_QUERY_ROOT },
    {
      predicate: ({ queryKey }: { queryKey: readonly unknown[] }) =>
        queryKey[0] === CONTENT_FOLLOW_QUERY_ROOT[0] &&
        queryKey[2] === MEMBER_FOLLOWING_LIST_TYPE,
    },
  ];
  for (const list of lists) {
    queryClient.removeQueries({ ...list, type: "inactive" });
  }

  await Promise.all([
    ...lists.map(async list => {
      await queryClient.invalidateQueries(list);
    }),
    queryClient.invalidateQueries({ queryKey: PROFILE_QUERY_ROOT }),
  ]);
};

/**
 * The follow routes of one member, in the shape `ContentFollowButton` takes:
 * `GET`, `PUT` and `DELETE /users/{userId}/follow` and
 * `GET /users/{userId}/followers` of `@vitnode/core`. Universal.
 */
export const memberFollowConfig = (userId: number): ContentFollowConfig => ({
  contentTypeId: MEMBER_FOLLOW_CONTEXT_TYPE,
  followers: async ({ cursor }) =>
    await fetcher({
      plugin: "@vitnode/core",
      method: "get",
      module: "users",
      path: "/{userId}/followers",
      args: { params: { userId }, query: { cursor } },
    }),
  id: userId,
  read: async () =>
    await fetcher({
      plugin: "@vitnode/core",
      method: "get",
      module: "users",
      path: "/{userId}/follow",
      args: { params: { userId } },
    }),
  save: async body =>
    await fetcher({
      plugin: "@vitnode/core",
      method: "put",
      module: "users",
      path: "/{userId}/follow",
      args: { params: { userId }, body },
    }),
  unfollow: async () =>
    await fetcher({
      plugin: "@vitnode/core",
      method: "delete",
      module: "users",
      path: "/{userId}/follow",
      args: { params: { userId } },
    }),
});
