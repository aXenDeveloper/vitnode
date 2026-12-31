import type { ContentFollowConfig } from "@vitnode/core/tanstack/follow";

import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { ContentFollowButton } from "@vitnode/core/tanstack/follow";

import { topicRef } from "@/content/refs";
import { manifest } from "@/manifest.gen";

/** The topic's follow routes, for the button and for warming it in a loader. */
export const topicFollowConfig = (
  topicId: number,
  read = fetcher,
): ContentFollowConfig => ({
  contentTypeId: topicRef.id,
  followers: async ({ cursor }) =>
    await fetcher({
      plugin: manifest.id,
      module: "content/topics",
      method: "get",
      path: "/{id}/followers",
      args: { params: { id: topicId }, query: { cursor } },
    }),
  id: topicId,
  read: async () =>
    await read({
      plugin: manifest.id,
      module: "content/topics",
      method: "get",
      path: "/{id}/follow",
      args: { params: { id: topicId } },
    }),
  save: async body =>
    await fetcher({
      plugin: manifest.id,
      module: "content/topics",
      method: "put",
      path: "/{id}/follow",
      args: { params: { id: topicId }, body },
    }),
  unfollow: async () =>
    await fetcher({
      plugin: manifest.id,
      module: "content/topics",
      method: "delete",
      path: "/{id}/follow",
      args: { params: { id: topicId } },
    }),
});

/** Follow the topic: hear about new comments and replies in it. */
export const TopicFollowButton = ({
  className,
  iconOnly,
  topicId,
}: {
  className?: string;
  /** Only the bell; the full control must be on the page too. */
  iconOnly?: boolean;
  topicId: number;
}) => (
  <ContentFollowButton
    className={className}
    iconOnly={iconOnly}
    {...topicFollowConfig(topicId)}
  />
);
