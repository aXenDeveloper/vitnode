import type { Forum } from "./forum-data";

import { indexBy } from "./forum-data";

/**
 * Whether the access rules let the viewer start a topic in the forum. A guest
 * passes where anyone may; the composer then asks them to sign in.
 */
export const canStartTopic = (forum: Pick<Forum, "access">): boolean =>
  forum.access.canCreate;

/** A forum in the topic picker, named by `label` when its parent is left out. */
export type TopicDestination = Forum & { label?: string };

/**
 * The forums the viewer may start a topic in, as a tree of their own. One
 * under a parent that takes no topics moves up to the nearest ancestor that
 * does (or to the top) and is labelled with the parents it skipped, so it
 * stays reachable and easy to recognise. `forums` comes in tree order, and the
 * picker keeps it.
 */
export const topicDestinations = (
  forums: readonly Forum[],
): TopicDestination[] => {
  const byId = indexBy(forums, forum => forum.id);
  const parentOf = (forum: Forum) =>
    forum.parentId === null ? undefined : byId.get(forum.parentId);

  return forums.flatMap((forum, position) => {
    if (!canStartTopic(forum)) return [];

    const skipped: string[] = [];
    let parent = parentOf(forum);
    while (parent && !canStartTopic(parent)) {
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
