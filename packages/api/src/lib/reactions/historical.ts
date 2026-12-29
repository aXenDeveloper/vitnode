import type { Context } from "hono";

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import type { ContentDatabase } from "@/content/server/service";

import {
  core_reactions,
  core_reactions_counts,
  core_reactions_counts_version_seq,
  core_reactions_entries,
} from "@/database/reactions";
import { core_roles } from "@/database/roles";
import { core_users, core_users_secondary_roles } from "@/database/users";
import { periodContaining } from "@/lib/ai/periods";
import { withoutRow } from "@/lib/api/error-without-row";
import { importInputIssue, zodImportedDate } from "@/lib/import-input";
import { queueReputationRecount } from "@/modules/reactions/tasks/recount-reputation.task";

import type { ReactionTargetRef } from "./service";
import type { RegisteredReactionTarget } from "./targets";

import { mostGenerousLimit } from "./policy";
import { recountReputation } from "./reputation";
import { lockReactionTargets, reactionEntriesWhere } from "./service";
import { findReactionTarget } from "./targets";

/** Reactions one {@link insertHistoricalReactions} call takes. */
export const HISTORICAL_REACTIONS_BATCH = 500;

/**
 * Why a whole batch was refused.
 *
 * - `invalid`: a value of the wrong type or out of its range, such as a date in
 *   the future or an id the target can't have.
 * - `not_allowed`: a key an import can't set, such as an author or points.
 * - `target_unknown`: no installed plugin registers this target, or the content
 *   type has no `reactions`.
 * - `target_unsupported`: the plugin's target has no `historical` reader.
 * - `transaction_required`: `tx` is the database, not a transaction.
 */
export type ReactionImportErrorCode =
  | "invalid"
  | "not_allowed"
  | "target_unknown"
  | "target_unsupported"
  | "transaction_required";

/**
 * A batch was refused. Nothing was written, so the caller's transaction stays
 * usable.
 */
export class ReactionImportError extends Error {
  constructor(
    code: ReactionImportErrorCode,
    message: string,
    { field = null }: { field?: null | string } = {},
  ) {
    super(message);
    this.name = "ReactionImportError";
    this.code = code;
    this.field = field;
  }

  readonly code: ReactionImportErrorCode;
  /** The refused key, such as `reactions.3.createdAt`. */
  readonly field: null | string;
}

/** One reaction a member gave in another system. */
export interface HistoricalReaction {
  /** When they gave it. Kept to the millisecond. */
  createdAt: Date;
  /** The `code` of a reaction in the catalog, such as `like`. */
  reaction: string;
  /** The item's id as text, such as `maintenance.itemId` of an imported record. */
  targetId: string;
  /** The `core_users` id of the member who reacted. */
  userId: number;
}

/** A batch for {@link insertHistoricalReactions}: reactions to items of one type. */
export interface HistoricalReactions {
  /**
   * At most {@link HISTORICAL_REACTIONS_BATCH}, in any order. Keep everything
   * one member gave to one item in the same call.
   */
  reactions: readonly HistoricalReaction[];
  /** The registered target, such as `{ pluginId: "@vitnode/forum", type: "forum.topic" }`. */
  target: ReactionTargetRef;
}

/**
 * Why a reaction can't be stored as things are now.
 *
 * - `current_day`: dated on the member's present day, so it would use up their
 *   daily limit. Import it again tomorrow.
 * - `member_unknown`: no such member. Guests and deleted accounts can't have
 *   reactions.
 * - `reaction_disabled`, `reaction_unknown`: the catalog's entry is turned off,
 *   or missing.
 * - `target_deleted`: only a placeholder of the item is left.
 * - `target_missing`: no such item.
 * - `target_unpublished`: a draft, or scheduled for later.
 */
export type HistoricalReactionRefusal =
  | "current_day"
  | "member_unknown"
  | "reaction_disabled"
  | "reaction_unknown"
  | "target_deleted"
  | "target_missing"
  | "target_unpublished";

/**
 * Why what is stored stayed as it is.
 *
 * - `item_limit`: the member's roles allow no further reaction on this item.
 *   Within one call the latest ones win.
 * - `newer_choice`: the member has since chosen another reaction here.
 * - `other_date`: they have this very reaction, given at another moment.
 */
export type HistoricalReactionConflict =
  | "item_limit"
  | "newer_choice"
  | "other_date";

/**
 * How one reaction ended.
 *
 * - `inserted`: stored now.
 * - `known`: stored before, with the same date. Nothing was written.
 * - `duplicate`: the batch has the same member, item and reaction twice. The
 *   earliest date counts. `of` is its index, and its result is the answer.
 * - `conflict`: nothing was written. `stored` is the member's reaction that
 *   stands in the way.
 * - `refused`: nothing was written.
 */
export type HistoricalReactionResult =
  | {
      reason: HistoricalReactionConflict;
      status: "conflict";
      stored: { createdAt: Date; reaction: string };
    }
  | { of: number; status: "duplicate" }
  | { reason: HistoricalReactionRefusal; status: "refused" }
  | { status: "inserted" }
  | { status: "known" };

export interface HistoricalReactionsResult {
  /**
   * The authors whose reputation has to be recounted once the transaction has
   * committed, in ascending order and never more than the batch has items. Also
   * those of `known` reactions, in case an earlier recount never ran.
   */
  reputationUserIds: number[];
  /** `results[i]` answers `reactions[i]`. */
  results: HistoricalReactionResult[];
}

const inputSchema = z.strictObject({
  reactions: z
    .array(
      z.strictObject({
        createdAt: zodImportedDate,
        reaction: z.string().min(1).max(32),
        targetId: z.string().min(1).max(64),
        userId: z.number().int().positive().max(2_147_483_647),
      }),
    )
    .max(HISTORICAL_REACTIONS_BATCH),
  target: z.strictObject({
    pluginId: z.string().min(1).max(100),
    type: z.string().min(1).max(100),
  }),
});

const parseInput = (
  input: HistoricalReactions,
): z.output<typeof inputSchema> => {
  const parsed = inputSchema.safeParse(input);
  if (parsed.success) return parsed.data;

  const { field, message, unknownKey } = importInputIssue(parsed.error);
  throw unknownKey
    ? new ReactionImportError(
        "not_allowed",
        `An imported reaction can't set "${field}".`,
        { field },
      )
    : new ReactionImportError(
        "invalid",
        `"${field}" of the imported reactions: ${message}`,
        { field: field || null },
      );
};

interface Row extends HistoricalReaction {
  index: number;
}

const parseRows = (
  reactions: readonly HistoricalReaction[],
  { definition }: RegisteredReactionTarget,
  now: Date,
): Row[] =>
  reactions.map((reaction, index) => {
    const targetId = definition.parseId(reaction.targetId);
    if (targetId === null) {
      throw new ReactionImportError(
        "invalid",
        `"${definition.type}" has no such ids.`,
        { field: `reactions.${index}.targetId` },
      );
    }
    if (reaction.createdAt > now) {
      throw new ReactionImportError("invalid", "The date is in the future.", {
        field: `reactions.${index}.createdAt`,
      });
    }

    return { ...reaction, index, targetId };
  });

type StoredReaction = Omit<HistoricalReaction, "targetId"> & {
  targetAuthorId: null | number;
  targetId: string;
};

const placeKey = (row: { targetId: string; userId: number }): string =>
  `${row.userId}:${row.targetId}`;

const entryKey = (row: Omit<HistoricalReaction, "createdAt">): string =>
  `${row.reaction}:${placeKey(row)}`;

/** Latest first, and the same order however the batch was sorted. */
const latestFirst = (a: HistoricalReaction, b: HistoricalReaction): number =>
  b.createdAt.getTime() - a.createdAt.getTime() ||
  (a.reaction === b.reaction ? 0 : a.reaction < b.reaction ? -1 : 1);

/**
 * How many different reactions each member may have on one item, from all their
 * roles that may react. At least one, because taking the right to react away
 * doesn't undo what they gave before.
 */
const readItemLimits = async (
  tx: ContentDatabase,
  members: readonly { id: number; roleId: number }[],
): Promise<Map<number, null | number>> => {
  const secondary = await tx
    .select({
      roleId: core_users_secondary_roles.roleId,
      userId: core_users_secondary_roles.userId,
    })
    .from(core_users_secondary_roles)
    .where(
      inArray(
        core_users_secondary_roles.userId,
        members.map(({ id }) => id),
      ),
    );
  const roleIds = Map.groupBy(
    [
      ...members.map(({ id, roleId }) => ({ roleId, userId: id })),
      ...secondary,
    ],
    ({ userId }) => userId,
  );
  const roles = await tx
    .select({
      id: core_roles.id,
      maxReactionsPerItem: core_roles.maxReactionsPerItem,
    })
    .from(core_roles)
    .where(
      and(
        inArray(core_roles.id, [
          ...new Set([...roleIds.values()].flat().map(({ roleId }) => roleId)),
        ]),
        eq(core_roles.allowReact, true),
      ),
    );
  const roleOf = new Map(roles.map(role => [role.id, role]));

  return new Map(
    [...roleIds].map(([userId, held]) => {
      const limit = mostGenerousLimit(
        held.flatMap(({ roleId }) => {
          const role = roleOf.get(roleId);

          return role ? [role.maxReactionsPerItem] : [];
        }),
      );

      return [userId, limit === null ? null : Math.max(limit, 1)];
    }),
  );
};

/**
 * Splits off what is answered by the rows themselves: repeats in the batch and
 * reactions the member has already. The rest is `open`.
 */
const settleRepeats = (
  rows: readonly Row[],
  stored: readonly StoredReaction[],
  results: HistoricalReactionResult[],
): { known: Set<StoredReaction>; open: Row[] } => {
  const storedAs = new Map(stored.map(row => [entryKey(row), row]));
  const firstOf = new Map<string, number>();
  const known = new Set<StoredReaction>();
  const open: Row[] = [];

  for (const row of rows.toSorted(
    (a, b) =>
      a.createdAt.getTime() - b.createdAt.getTime() || a.index - b.index,
  )) {
    const key = entryKey(row);
    const first = firstOf.get(key);
    if (first !== undefined) {
      results[row.index] = { of: first, status: "duplicate" };
      continue;
    }
    firstOf.set(key, row.index);

    const same = storedAs.get(key);
    if (!same) open.push(row);
    else if (same.createdAt.getTime() === row.createdAt.getTime()) {
      known.add(same);
      results[row.index] = { status: "known" };
    } else {
      results[row.index] = {
        reason: "other_date",
        status: "conflict",
        stored: { createdAt: same.createdAt, reaction: same.reaction },
      };
    }
  }

  return { known, open };
};

/**
 * Which of one member's `candidates` for one item fit beside what they have
 * there. What is stored is never replaced.
 */
const settlePlace = (
  candidates: readonly Row[],
  stored: readonly StoredReaction[],
  {
    known,
    limit,
    results,
  }: {
    known: ReadonlySet<StoredReaction>;
    limit: null | number;
    results: HistoricalReactionResult[];
  },
): Row[] => {
  const present: HistoricalReaction[] = [...stored];
  // Stored rows the batch doesn't name are the member's own doing.
  const [choice] = stored.filter(row => !known.has(row)).toSorted(latestFirst);
  const accepted: Row[] = [];

  for (const row of candidates.toSorted(latestFirst)) {
    const newer = choice && choice.createdAt > row.createdAt;
    if (!newer && (limit === null || present.length < limit)) {
      accepted.push(row);
      present.push(row);
      results[row.index] = { status: "inserted" };
      continue;
    }
    const { createdAt, reaction } = newer
      ? choice
      : present.toSorted(latestFirst)[0];
    results[row.index] = {
      reason: newer ? "newer_choice" : "item_limit",
      status: "conflict",
      stored: { createdAt, reaction },
    };
  }

  return accepted;
};

/** Sets the counts of what was inserted to what the entries say. */
const recountTargets = async (
  tx: ContentDatabase,
  target: ReactionTargetRef,
  inserted: readonly { reactionId: number; targetId: string }[],
): Promise<void> => {
  const { reactionId, targetId } = core_reactions_entries;
  const counts = await tx
    .select({ count: sql<number>`count(*)::int`, reactionId, targetId })
    .from(core_reactions_entries)
    .where(
      and(
        reactionEntriesWhere(target, [
          ...new Set(inserted.map(row => row.targetId)),
        ]),
        inArray(reactionId, [...new Set(inserted.map(row => row.reactionId))]),
      ),
    )
    .groupBy(targetId, reactionId);
  const version = sql`nextval(${core_reactions_counts_version_seq.seqName})`;

  await tx
    .insert(core_reactions_counts)
    .values(
      counts.map(row => ({
        ...row,
        pluginId: target.pluginId,
        targetType: target.type,
        version,
      })),
    )
    .onConflictDoUpdate({
      set: { count: sql`excluded."count"`, version },
      target: [
        core_reactions_counts.pluginId,
        core_reactions_counts.targetType,
        core_reactions_counts.targetId,
        core_reactions_counts.reactionId,
      ],
    });
};

const writeBatch = async (
  c: Context,
  tx: ContentDatabase,
  {
    now,
    readTargets,
    registered,
    rows,
  }: {
    now: Date;
    readTargets: NonNullable<
      RegisteredReactionTarget["definition"]["historical"]
    >;
    registered: RegisteredReactionTarget;
    rows: readonly Row[];
  },
): Promise<HistoricalReactionsResult> => {
  const { definition, pluginId } = registered;
  const target = { pluginId, type: definition.type };
  const targetIds = [...new Set(rows.map(row => row.targetId))];
  const memberIds = [...new Set(rows.map(row => row.userId))];

  // Every live write of an item takes the same lock, so nothing below changes
  // before the caller's transaction ends.
  await lockReactionTargets(tx, target, targetIds);
  const targets = await readTargets(c, tx, { ids: targetIds });
  const authorIds = [...targets.values()].flatMap(({ authorId }) =>
    authorId === null ? [] : [authorId],
  );
  // Locked like by a foreign key. A missing one would end the transaction.
  const people = await tx
    .select({
      id: core_users.id,
      roleId: core_users.roleId,
      timeZone: core_users.timeZone,
    })
    .from(core_users)
    .where(inArray(core_users.id, [...new Set([...memberIds, ...authorIds])]))
    .orderBy(asc(core_users.id))
    .for("key share");
  const personOf = new Map(people.map(person => [person.id, person]));
  const catalog = await tx
    .select({
      code: core_reactions.code,
      enabled: core_reactions.enabled,
      id: core_reactions.id,
    })
    .from(core_reactions)
    .where(
      inArray(core_reactions.code, [...new Set(rows.map(row => row.reaction))]),
    )
    .orderBy(asc(core_reactions.id))
    .for("key share");
  const reactionOf = new Map(catalog.map(entry => [entry.code, entry]));
  const stored: StoredReaction[] = await tx
    .select({
      createdAt: core_reactions_entries.createdAt,
      reaction: core_reactions.code,
      targetAuthorId: core_reactions_entries.targetAuthorId,
      targetId: core_reactions_entries.targetId,
      userId: core_reactions_entries.userId,
    })
    .from(core_reactions_entries)
    .innerJoin(
      core_reactions,
      eq(core_reactions.id, core_reactions_entries.reactionId),
    )
    .where(
      and(
        reactionEntriesWhere(target, targetIds),
        inArray(core_reactions_entries.userId, memberIds),
      ),
    );

  const refusalOf = (row: Row): HistoricalReactionRefusal | null => {
    const item = targets.get(row.targetId);
    if (!item) return "target_missing";
    if (item.state === "deleted") return "target_deleted";
    if (item.state === "unpublished") return "target_unpublished";
    const member = personOf.get(row.userId);
    if (!member) return "member_unknown";
    const reaction = reactionOf.get(row.reaction);
    if (!reaction) return "reaction_unknown";
    if (!reaction.enabled) return "reaction_disabled";
    // The daily limits count the stored reactions of this very period.
    const { start } = periodContaining(now, "day", member.timeZone ?? "UTC");

    return row.createdAt >= start ? "current_day" : null;
  };

  const results: HistoricalReactionResult[] = [];
  const { known, open } = settleRepeats(rows, stored, results);
  const places = new Map<string, Row[]>();
  for (const row of open) {
    const reason = refusalOf(row);
    if (reason) {
      results[row.index] = { reason, status: "refused" };
      continue;
    }
    const place = places.get(placeKey(row));
    if (place) place.push(row);
    else places.set(placeKey(row), [row]);
  }

  // Almost everybody gave an item one reaction, which any limit allows.
  const storedAt = Map.groupBy(stored, placeKey);
  const crowded = new Set(
    [...places].flatMap(([key, candidates]) =>
      candidates.length + (storedAt.get(key)?.length ?? 0) > 1
        ? [candidates[0].userId]
        : [],
    ),
  );
  const limits =
    crowded.size === 0
      ? new Map<number, null | number>()
      : await readItemLimits(
          tx,
          people.filter(({ id }) => crowded.has(id)),
        );
  const accepted = [...places].flatMap(([key, candidates]) =>
    settlePlace(candidates, storedAt.get(key) ?? [], {
      known,
      limit: limits.get(candidates[0].userId) ?? null,
      results,
    }),
  );

  const authorOf = (row: Row): null | number => {
    const authorId = targets.get(row.targetId)?.authorId ?? null;

    return definition.reputation === false ||
      authorId === row.userId ||
      authorId === null ||
      !personOf.has(authorId)
      ? null
      : authorId;
  };
  const entries = accepted
    // Oldest first, so ids follow the dates within a batch.
    .toSorted((a, b) => -latestFirst(a, b))
    .flatMap(row => {
      const reaction = reactionOf.get(row.reaction);

      return reaction
        ? [
            {
              createdAt: row.createdAt,
              pluginId: target.pluginId,
              reactionId: reaction.id,
              targetAuthorId: authorOf(row),
              targetId: row.targetId,
              targetType: target.type,
              userId: row.userId,
            },
          ]
        : [];
    });
  if (entries.length > 0) {
    await tx.insert(core_reactions_entries).values(entries);
    await recountTargets(tx, target, entries);
  }

  const reputationUserIds = new Set(
    [...entries, ...known].flatMap(({ targetAuthorId }) =>
      targetAuthorId === null ? [] : [targetAuthorId],
    ),
  );

  return {
    reputationUserIds: [...reputationUserIds].sort((a, b) => a - b),
    results,
  };
};

/**
 * Stores reactions of another system with their original dates, inside the
 * caller's transaction. For trusted server code, such as an import script: it
 * checks no permission and no daily limit. Server-only.
 *
 * Who wrote an item, and so who gets the points, comes from the item itself. An
 * own reaction is stored without points, and so is one on an item without an
 * account: a guest's, an anonymous or a deleted member's. Name the authors
 * first, because a later change of author doesn't move the points.
 *
 * Nothing stored is ever replaced, so a repeated call writes nothing. It can't
 * tell that a member took an imported reaction back, though. Keep your own note
 * of what you imported, and don't send it again.
 *
 * Counts are correct at once. Reputation isn't touched here: recount
 * `reputationUserIds` with {@link dispatchHistoricalReputationRecount} in the
 * same transaction, or with {@link recountHistoricalReputation} after the
 * commit. Both add up what is stored, so repeating them adds nothing.
 *
 * Nobody hears about it: no event, no notification and no live update. The
 * number of statements doesn't grow with the batch. The items stay locked until
 * your transaction ends, so members can't react to them or edit them meanwhile.
 * Use one call per transaction, at `READ COMMITTED`, and repeat it after a
 * deadlock (`40P01`).
 *
 * @throws {ReactionImportError} The whole batch was refused and nothing was
 * written. A reaction that can't be stored doesn't throw: see `results`.
 *
 * @example
 * ```ts
 * import {
 *   dispatchHistoricalReputationRecount,
 *   insertHistoricalReactions,
 * } from "@vitnode/api/lib/reactions/historical";
 *
 * const results = await c.get("db").transaction(async tx => {
 *   const { reputationUserIds, results } = await insertHistoricalReactions(
 *     c,
 *     tx,
 *     {
 *       reactions: [
 *         {
 *           createdAt: new Date("2019-04-02T18:30:00.000Z"),
 *           reaction: "like",
 *           targetId: topic.itemId,
 *           userId: member.userId,
 *         },
 *       ],
 *       target: { pluginId: "@vitnode/forum", type: "forum.topic" },
 *     },
 *   );
 *   await dispatchHistoricalReputationRecount(c, reputationUserIds, { tx });
 *
 *   return results;
 * });
 * ```
 */
export const insertHistoricalReactions = async (
  c: Context,
  tx: ContentDatabase,
  input: HistoricalReactions,
): Promise<HistoricalReactionsResult> => {
  // Without a transaction the locks would end at once.
  if (!("rollback" in tx)) {
    throw new ReactionImportError(
      "transaction_required",
      "Pass the transaction, not the database.",
    );
  }
  const { reactions, target } = parseInput(input);
  const registered = findReactionTarget(c.get("core")?.reactions, target);
  if (!registered) {
    throw new ReactionImportError(
      "target_unknown",
      `No installed plugin registers "${target.type}" of "${target.pluginId}" for reactions.`,
      { field: "target" },
    );
  }
  const { historical: readTargets } = registered.definition;
  if (!readTargets) {
    throw new ReactionImportError(
      "target_unsupported",
      `"${target.type}" has no \`historical\` reader. Add one to its reaction target.`,
      { field: "target.type" },
    );
  }
  const now = new Date();
  const rows = parseRows(reactions, registered, now);
  if (rows.length === 0) return { reputationUserIds: [], results: [] };

  return await writeBatch(c, tx, {
    now,
    readTargets,
    registered,
    rows,
  }).catch((error: unknown) => {
    throw withoutRow(error);
  });
};

/**
 * Sets the reputation of these members to the points of the reactions they have
 * received, now and in this process. Call it after the transaction of
 * {@link insertHistoricalReactions} has committed. Repeating it adds nothing,
 * and a reaction given meanwhile isn't lost. Unlike a recount in the AdminCP it
 * emits no `reputation.changed`. Server-only.
 *
 * @returns How many totals changed.
 */
export const recountHistoricalReputation = async (
  c: Context,
  userIds: readonly number[],
): Promise<number> => await recountReputation(c, userIds, { quiet: true });

/**
 * Leaves {@link recountHistoricalReputation} to the running app's queue. Pass
 * the transaction that writes the reactions: then both are committed together
 * or not at all. It is tried up to 3 times. Dispatching the
 * same members again is safe. Server-only.
 *
 * @returns The ids of the stored tasks, one per 5000 members.
 */
export const dispatchHistoricalReputationRecount = async (
  c: Context,
  userIds: readonly number[],
  { tx }: { tx?: ContentDatabase } = {},
): Promise<number[]> =>
  await queueReputationRecount(c, [...new Set(userIds)], {
    // After the app's own tasks, so an import doesn't hold up its emails.
    priority: -10,
    quiet: true,
    tx,
  });
