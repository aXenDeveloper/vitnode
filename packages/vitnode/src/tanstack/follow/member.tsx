import { useQueryClient } from "@tanstack/react-query";
import { MEMBER_FOLLOW_CONTEXT_TYPE } from "@vitnode/api/lib/member-follows/limits";

import type { ContentFollowConfig, FollowMessages } from "./query";

import { fetcher } from "../fetcher";
import { ContentFollowButton } from "./follow-button";
import {
  MEMBER_FOLLOWING_LIST_TYPE,
  refreshMemberFollows,
} from "./member-query";

/** The follow control's texts for a member. */
export const MEMBER_FOLLOW_MESSAGES =
  "core.follow.member" satisfies FollowMessages;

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

/**
 * The members one member follows, as the followers dialog lists them:
 * `GET /users/{userId}/following`. Universal.
 */
export const memberFollowingListConfig = (
  userId: number,
): Pick<ContentFollowConfig, "contentTypeId" | "followers" | "id"> => ({
  contentTypeId: MEMBER_FOLLOWING_LIST_TYPE,
  followers: async ({ cursor }) =>
    await fetcher({
      plugin: "@vitnode/core",
      method: "get",
      module: "users",
      path: "/{userId}/following",
      args: { params: { userId }, query: { cursor } },
    }),
  id: userId,
});

/**
 * The split Follow control of `ContentFollowButton` for a member - on their
 * profile header or preview card: `[Follow][count][v]`, the chevron picking
 * in-app and email delivery for what they publish, and whether to follow
 * anonymously. Guests get a sign-in link. Render it only for someone other
 * than the viewer whose profile says they accept followers; the API answers
 * `403` otherwise, which the control shows as an error toast. Each saved change
 * refreshes the profiles and the viewer's lists of followed members. Universal.
 *
 * @example
 * ```tsx
 * import { MemberFollowButton } from "@vitnode/core/tanstack/follow";
 *
 * <MemberFollowButton userId={profile.id} />;
 * ```
 */
export const MemberFollowButton = ({
  className,
  hideCount,
  iconOnly,
  onChange,
  size,
  userId,
}: {
  className?: string;
  /** Leaves out the follower count segment - on a profile that shows it in its stats. */
  hideCount?: boolean;
  /** Only the bell, as a 36px icon button; see `ContentFollowButton`. */
  iconOnly?: boolean;
  /** Called after each saved change. */
  onChange?: () => void;
  /** Button height: `"sm"` (32px, default) or `"default"` (36px). */
  size?: "default" | "sm";
  /** The member to follow. */
  userId: number;
}) => {
  const queryClient = useQueryClient();

  return (
    <ContentFollowButton
      className={className}
      hideCount={hideCount}
      iconOnly={iconOnly}
      messages={MEMBER_FOLLOW_MESSAGES}
      onChange={() => {
        void refreshMemberFollows(queryClient);
        onChange?.();
      }}
      size={size}
      {...memberFollowConfig(userId)}
    />
  );
};
