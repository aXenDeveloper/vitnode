import { Skeleton } from "@/components/ui/skeleton";

import type {
  ContentFollowConfig,
  FollowListMessages,
  FollowMessages,
} from "./query";

export interface FollowersListProps {
  config: Pick<ContentFollowConfig, "contentTypeId" | "followers" | "id">;
  followerCount: number;
  /**
   * Which list of `messages` words the dialog: `followers` (default), or
   * `following` for the members someone follows.
   */
  list?: "followers" | "following";
  /** The follow control's message namespace. Defaults to `core.follow`. */
  messages?: FollowMessages;
  open: boolean;
  userId: number;
}

/** A content follow has only a followers list; a member also has whom they follow. */
export const followListMessages = (
  messages: FollowMessages,
  list: "followers" | "following" = "followers",
): FollowListMessages =>
  messages === "core.follow"
    ? "core.follow.followers"
    : list === "following"
      ? "core.follow.member.following_list"
      : "core.follow.member.followers";

export const FollowerRowSkeleton = () => (
  <div aria-hidden="true" className="flex h-14 items-center gap-3">
    <Skeleton className="size-8 shrink-0 rounded-full" />
    <div className="flex flex-col gap-1.5">
      <Skeleton className="h-3.5 w-40" />
      <Skeleton className="h-3 w-20" />
    </div>
  </div>
);

/**
 * As many rows as the list has, up to the height where it scrolls, or the
 * shape of the message for an empty one.
 */
export const FollowersPending = ({
  followerCount,
}: Pick<FollowersListProps, "followerCount">) =>
  followerCount === 0 ? (
    <div
      aria-hidden="true"
      className="flex h-30.75 flex-col items-center justify-center gap-2"
    >
      <Skeleton className="size-12 rounded-full" />
      <Skeleton className="h-4 w-28" />
      <Skeleton className="h-3.5 w-48" />
    </div>
  ) : (
    <div className="flex max-h-[min(28rem,60dvh)] flex-col overflow-hidden">
      {Array.from({ length: Math.min(followerCount, 8) }, (_, index) => (
        <FollowerRowSkeleton key={index} />
      ))}
    </div>
  );
