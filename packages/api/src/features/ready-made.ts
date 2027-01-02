import type { RefNeeds, RefWhere } from "./columns";

import { decision, humanize, image, rating, ref, text } from "./columns";

/** What the ready-made tables share: anybody reads, members add and take back. */
const BY_MEMBERS = {
  create: "member",
  read: "everyone",
  remove: "owner",
} as const;

interface Options<Row> {
  /** The button that adds one, and what an empty list says. */
  labels?: { create?: string; empty?: string; remove?: string };
  /** Rows the site starts with; `on` counts the rows of the table from 1. */
  seed?: readonly (Row & { by?: string; on: number })[];
}

const commentPhoto = () => image({ optional: true });

type CommentPhoto<Photos extends boolean> = Photos extends true
  ? { photo: ReturnType<typeof commentPhoto> }
  : object;

interface Needs {
  /** The table a member needs a row of their own in, for the same one. */
  needs?: RefNeeds | string;
}

/**
 * Comments under the rows of another table. Their authors edit and delete them,
 * and the author of the row is notified. With `photos`, each can have a photo.
 *
 * @example
 * ```ts
 * comments: commentsOn("recipes", { seed: [{ by: "Leo", on: 1, text: "Lovely!" }] }),
 * ```
 */
export const commentsOn = <
  const Table extends string,
  const Photos extends boolean = false,
>(
  table: Table,
  {
    labels,
    photos,
    seed = [],
  }: { photos?: Photos } & Options<{ text: string }> = {},
) => ({
  ...BY_MEMBERS,
  columns: {
    on: ref(table, { label: humanize(table) }),
    text: text({ label: "Comment", max: 2000, multiline: true }),
    ...((photos ? { photo: commentPhoto() } : {}) as CommentPhoto<Photos>),
  },
  labels: { create: "Add a comment", empty: "No comments yet", ...labels },
  notify: "parentOwner" as const,
  order: "createdAt" as const,
  seed,
  update: "owner" as const,
});

/**
 * One to five stars for the rows of another table: one rating per member, which
 * they can change, and none for their own rows. `order: "-ratings"` on that
 * table puts the best rated first.
 *
 * @example
 * ```ts
 * ratings: ratingsOn("recipes", { seed: [{ by: "Leo", on: 1, stars: 5 }] }),
 * ```
 */
export const ratingsOn = <const Table extends string>(
  table: Table,
  { labels, needs, seed = [] }: Options<{ stars: number }> & Needs = {},
) => ({
  ...BY_MEMBERS,
  columns: {
    on: ref(table, {
      label: humanize(table),
      needs,
      oncePerUser: true,
      own: false,
    }),
    stars: rating(),
  },
  labels: { create: "Rate", empty: "No ratings yet", ...labels },
  seed,
  update: "owner" as const,
});

/**
 * Reviews of the rows of another table: one to five stars and a text, one for
 * each member, never for their own. With `needs`, only from members with a row
 * in that table, like those who ordered a product. An order that was cancelled
 * doesn't count.
 *
 * @example
 * ```ts
 * reviews: reviewsOn("products", { needs: "orders" }),
 * ```
 */
export const reviewsOn = <const Table extends string>(
  table: Table,
  {
    labels,
    needs,
    seed = [],
  }: Needs & Options<{ stars: number; text: string }> = {},
) => ({
  ...BY_MEMBERS,
  columns: {
    on: ref(table, {
      label: humanize(table),
      needs,
      oncePerUser: true,
      own: false,
    }),
    stars: rating(),
    text: text({ label: "Review", max: 2000, multiline: true }),
  },
  labels: { create: "Write a review", empty: "No reviews yet", ...labels },
  notify: "parentOwner" as const,
  seed,
  update: "owner" as const,
});

/**
 * Votes for the rows of another table, one per member for each row and none for
 * their own. With `per`, the name of a `ref` column of that table, one vote for
 * everything it points at: `per: "contest"` is one vote per contest.
 * `order: "-votes"` on that table puts the most votes first.
 *
 * @example
 * ```ts
 * votes: votesOn("entries", { per: "contest" }),
 * ```
 */
export const votesOn = <const Table extends string>(
  table: Table,
  {
    labels,
    per,
    seed = [],
  }: Options<unknown> & {
    per?: string;
  } = {},
) => ({
  ...BY_MEMBERS,
  columns: {
    on: ref(table, {
      label: humanize(table),
      oncePerUser: per ?? true,
      own: false,
    }),
  },
  labels: {
    create: "Vote",
    empty: "No votes yet",
    remove: "Take back vote",
    ...labels,
  },
  seed,
});

/**
 * Who belongs to the rows of another table: the members of a group, the people
 * of a club. Joining takes one click. With `ask`, whoever started the group
 * approves each request first, in every group or in those with these values.
 *
 * Its name then works in the rules of that table and of all that refer to it:
 * `create: "members"`. Add `authorJoins: "members"` to the other table, so that
 * whoever starts a group is in it.
 *
 * @example
 * ```ts
 * members: membersOf("groups", { ask: { private: true } }),
 * posts: {
 *   columns: { group: ref("groups"), title: text() },
 *   create: "members",
 *   read: ["members", { by: "everyone", where: { group: { private: false } } }],
 * },
 * ```
 */
export const membersOf = <const Table extends string>(
  table: Table,
  {
    ask = false,
    labels,
    max,
    seed = [],
  }: Options<{ status?: "approved" | "rejected" | "waiting" }> & {
    /** Whether joining takes an approval: always, or by the row's values. */
    ask?: boolean | RefWhere;
    /** How many can be in one, or the `int()` column that says so. */
    max?: number | string;
  } = {},
) => ({
  columns: {
    on: ref(table, { label: humanize(table), max, oncePerUser: true }),
    status: decision({
      by: "parentOwner",
      labels: { approve: "Accept", reject: "Decline", reopen: "Put on hold" },
      ...(ask === true ? {} : { when: ask === false ? false : { on: ask } }),
    }),
  },
  create: "member" as const,
  labels: {
    create: ask === true ? "Ask to join" : "Join",
    empty: "Nobody yet",
    remove: "Leave",
    ...labels,
  },
  order: "createdAt" as const,
  read: { by: "everyone", where: { status: "approved" } } as const,
  remove: "parentOwner" as const,
  seed: seed.map(row => ({ status: "approved" as const, ...row })),
});
