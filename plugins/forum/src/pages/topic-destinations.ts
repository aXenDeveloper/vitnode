import type { Forum } from "./forum-data";

import { indexBy } from "./forum-data";

/**
 * Whether the access rules let the viewer start a topic in the forum. A guest
 * passes where anyone may; the composer then asks them to sign in. A forum that
 * links elsewhere takes no topics.
 */
export const canStartTopic = (
  forum: Pick<Forum, "access" | "metadata">,
): boolean => forum.access.canCreate && !forum.metadata.redirectUrl;

/** A forum in the topic picker, named by `label` when its parent is left out. */
export type TopicDestination = Forum & { label?: string };

/**
 * The forums that pass `include` - by default, those the viewer may start a
 * topic in - as a tree of their own. One under a parent that doesn't pass moves
 * up to the nearest ancestor that does (or to the top) and is labelled with the
 * parents it skipped, so it stays reachable and easy to recognise. `forums`
 * comes in tree order, and the picker keeps it.
 */
export const topicDestinations = (
  forums: readonly Forum[],
  include: (forum: Forum) => boolean = canStartTopic,
): TopicDestination[] => {
  const byId = indexBy(forums, forum => forum.id);
  const parentOf = (forum: Forum) =>
    forum.parentId === null ? undefined : byId.get(forum.parentId);

  return forums.flatMap((forum, position) => {
    if (!include(forum)) return [];

    const skipped: string[] = [];
    let parent = parentOf(forum);
    while (parent && !include(parent)) {
      skipped.unshift(parent.name);
      parent = parentOf(parent);
    }

    return [
      {
        ...forum,
        label: skipped.length
          ? [...skipped, forum.name].join(" / ")
          : undefined,
        parentId: parent?.id ?? null,
        position,
      },
    ];
  });
};
