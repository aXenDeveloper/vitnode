/** What a forum's **Best answers** setting resolves to. */
export const FORUM_SOLUTION_MODES = ["enabled", "disabled"] as const;

export type ForumSolutionMode = (typeof FORUM_SOLUTION_MODES)[number];

/**
 * The values an administrator picks for a forum's **Best answers**: its own
 * mode, or `inherit` to follow the parent forum. A forum saved before the
 * setting existed has no value, which also inherits; see
 * {@link resolveForumSolutions}.
 */
export const FORUM_SOLUTION_SETTING_VALUES = [
  "inherit",
  ...FORUM_SOLUTION_MODES,
] as const;

/**
 * What a top-level forum without a value does. Off, so marking answers is
 * something an administrator turns on for help and support forums.
 */
export const FORUM_SOLUTIONS_DEFAULT: ForumSolutionMode = "disabled";

/**
 * Whether a topic starter may still choose or change the solution of a closed
 * topic. Closing stops replies, so by default only a moderator with
 * `can_manage_solutions` corrects the answer of a closed topic.
 */
export const FORUM_SOLUTIONS_AUTHOR_WHEN_CLOSED = false;

/**
 * Whether a starter may mark their own reply as the answer. Allowed, because
 * people often post the fix they found themselves. No points are awarded for
 * any solution.
 */
export const FORUM_SOLUTIONS_ALLOW_SELF_ANSWER = true;

export const isForumSolutionMode = (
  value: unknown,
): value is ForumSolutionMode =>
  typeof value === "string" &&
  (FORUM_SOLUTION_MODES as readonly string[]).includes(value);

/** One forum as {@link resolveForumSolutions} reads it. */
export interface ForumSolutionNode {
  id: number;
  /** The forum's stored `solutions` value; anything but a mode inherits. */
  mode: unknown;
  parentId: null | number;
}

/**
 * The ids of forums whose topics take solutions: a forum's own value, else the
 * nearest ancestor's, else {@link FORUM_SOLUTIONS_DEFAULT}. A cycle or a
 * missing parent ends the walk at the default.
 */
export const resolveForumSolutions = (
  forums: readonly ForumSolutionNode[],
): Set<number> => {
  const byId = new Map(forums.map(forum => [forum.id, forum]));
  const resolved = new Map<number, ForumSolutionMode>();

  const resolve = (id: number): ForumSolutionMode => {
    const known = resolved.get(id);
    if (known) return known;

    const seen = new Set<number>();
    let current = byId.get(id);
    let mode: ForumSolutionMode = FORUM_SOLUTIONS_DEFAULT;
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      const cached = resolved.get(current.id);
      if (cached) {
        mode = cached;
        break;
      }
      if (isForumSolutionMode(current.mode)) {
        mode = current.mode;
        break;
      }
      current =
        current.parentId === null ? undefined : byId.get(current.parentId);
    }
    for (const visited of seen) resolved.set(visited, mode);

    return mode;
  };

  return new Set(
    forums.filter(forum => resolve(forum.id) === "enabled").map(f => f.id),
  );
};
