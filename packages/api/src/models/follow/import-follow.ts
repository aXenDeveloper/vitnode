import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, eq, inArray, or } from "drizzle-orm";
import { z } from "zod";

import type { ContentAccessScopeRef } from "@/content/access/server/source";
import type { ContentId } from "@/content/ids";
import type { FollowDelivery } from "@/lib/notifications/follow";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import { loadContentAccessActors } from "@/content/access/server/actor";
import {
  canAccessContentRecord,
  contentAccessFlagsForScopes,
  readableAccessGroups,
} from "@/content/access/server/decide";
import { contentRecordAccessScopes } from "@/content/access/server/source";
import { contentIdKey, parseContentId } from "@/content/ids";
import {
  type AnyContentModel,
  contentDefinitionOf,
  findContentModel,
} from "@/content/server/model";
import { contentFollowAvailability } from "@/content/server/notifications/follow-delivery";
import { isContentBaseRowPublic } from "@/content/server/visibility";
import { core_users_deletions } from "@/database/account-deletions";
import { core_content_containers } from "@/database/content-containers";
import { core_content_follows } from "@/database/content-follows";
import { core_user_blocks } from "@/database/user-blocks";
import { core_user_follows } from "@/database/user-follows";
import { core_users } from "@/database/users";
import {
  findOpenAccountDeletion,
  OPEN_ACCOUNT_DELETION_STATUSES,
} from "@/lib/account-deletion/requests";
import { withoutRow } from "@/lib/api/error-without-row";
import { importInputIssue, zodImportedPastDate } from "@/lib/import-input";
import { shiftMemberFollowCounters } from "@/lib/member-follows/follows";
import { MEMBER_FOLLOW_CONTEXT_TYPE } from "@/lib/member-follows/limits";
import { maxFollowingOf } from "@/lib/member-follows/policy";
import { NOTIFICATION_EMAIL_MODES } from "@/lib/notifications/types";
import { withDatabase } from "@/lib/with-database";

/**
 * Why a follow wasn't imported.
 *
 * - `invalid`: a value of the wrong type or out of its range, such as a date in
 *   the future.
 * - `not_allowed`: a key an import can't set, such as `push`.
 * - `target_unsupported`: no installed plugin registers this content type or
 *   container collection, or it has no `follow`.
 * - `target_unknown`: no such record or container.
 * - `target_unreadable`: the member can't read it now: a draft, a hidden
 *   record, or one that access rules keep from them.
 * - `member_unknown`: no such member.
 * - `member_unavailable`: the account waits to be deleted.
 * - `email_unconfirmed`: email delivery for a member whose address isn't
 *   confirmed. Import the follow with `email: "none"` instead.
 * - `self_follow`: a member can't follow themselves.
 * - `followers_off`: the member doesn't accept new followers.
 * - `blocked`: one of the two members shut the other out.
 * - `follow_limit`: the member's roles allow no more follows of members.
 * - `transaction_required`: `tx` is the database, not a transaction.
 */
export type FollowImportErrorCode =
  | "blocked"
  | "email_unconfirmed"
  | "follow_limit"
  | "followers_off"
  | "invalid"
  | "member_unavailable"
  | "member_unknown"
  | "not_allowed"
  | "self_follow"
  | "target_unknown"
  | "target_unreadable"
  | "target_unsupported"
  | "transaction_required";

/**
 * A follow was refused. Nothing was written, so the caller's transaction stays
 * usable. The message names nobody and never says who follows what.
 */
export class FollowImportError extends Error {
  constructor(
    code: FollowImportErrorCode,
    message: string,
    { field = null }: { field?: null | string } = {},
  ) {
    super(message);
    this.name = "FollowImportError";
    this.code = code;
    this.field = field;
  }

  readonly code: FollowImportErrorCode;
  /** The refused key, such as `followedAt` or `delivery.email`. */
  readonly field: null | string;
}

/** What {@link ImportedContentFollow} and {@link ImportedMemberFollow} share. */
interface ImportedFollow {
  /**
   * `true` hides the follow from everyone but the member who made it. Counts
   * include it either way. Say `true` when the other system doesn't tell.
   */
  anonymous: boolean;
  /**
   * How it delivers what happens from now on. `{ email: "none", inApp: false }`
   * keeps it silent. An email mode has to be the member's own choice for this
   * follow: agreeing to a newsletter isn't one, and neither is following.
   */
  delivery: FollowDelivery;
  /** When they started following, to the millisecond. Shown in the lists. */
  followedAt: Date;
  /**
   * What your own mapping says. `new`: it doesn't have this follow yet. `replay`:
   * it was imported before, and nothing is written, whatever happened since.
   */
  mapping: "new" | "replay";
}

/** A follow of a record or a container, for {@link insertImportedContentFollow}. */
export interface ImportedContentFollow extends ImportedFollow {
  /**
   * The id of the content type, such as `forum.topic`, or of the container
   * collection, such as `forum.forums`.
   */
  contentTypeId: string;
  /** The record's or container's id. */
  itemId: ContentId;
  /** The member who follows. */
  userId: number;
}

/** A follow of a member, for {@link insertImportedMemberFollow}. */
export interface ImportedMemberFollow extends ImportedFollow {
  /** The member who follows. */
  followerId: number;
  /** The member they follow. */
  followingId: number;
}

/**
 * - `imported`: they follow it now. `unavailable` names the channels of
 *   `delivery` this site can't use at the moment. The choice is saved and
 *   counts once the site can.
 * - `unchanged`: it was there already, exactly like this.
 * - `conflict`: nothing was written. `following` means that they follow it with
 *   another date or other settings, `unfollowed` that they stopped, and
 *   `missing` that a `replay` found no follow.
 */
export type ImportedFollowResult =
  | { reason: "following" | "missing" | "unfollowed"; status: "conflict" }
  | { status: "imported"; unavailable: ("email" | "inApp")[] }
  | { status: "unchanged" };

type FollowDatabase = Omit<Context["var"]["db"], "$client">;

const memberId = z.number().int().positive().max(2_147_483_647);

const shared = {
  anonymous: z.boolean(),
  delivery: z.strictObject({
    email: z.enum(NOTIFICATION_EMAIL_MODES),
    inApp: z.boolean(),
  }),
  followedAt: zodImportedPastDate,
  mapping: z.enum(["new", "replay"]),
};

const contentFollowSchema = z.strictObject({
  ...shared,
  contentTypeId: z.string().min(1).max(100),
  itemId: z.union([z.number(), z.string()]),
  userId: memberId,
});

const memberFollowSchema = z.strictObject({
  ...shared,
  followerId: memberId,
  followingId: memberId,
});

const parseFollow = <T>(schema: z.ZodType<T>, input: unknown): T => {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;

  const { field, message, unknownKey } = importInputIssue(parsed.error);
  if (unknownKey) {
    throw new FollowImportError(
      "not_allowed",
      `An imported follow can't set "${field}".`,
      { field },
    );
  }
  throw new FollowImportError(
    "invalid",
    `"${field}" of the imported follow: ${message}`,
    { field: field || null },
  );
};

/** Drizzle quotes parameters, and those say who follows what. */
const withoutFollow = async <T>(run: () => Promise<T>): Promise<T> => {
  try {
    return await run();
  } catch (error) {
    throw error instanceof FollowImportError ? error : withoutRow(error);
  }
};

const requireTransaction = (tx: FollowDatabase): void => {
  // Without a transaction a follow could stay behind without its counters or
  // the caller's mapping.
  if (!("rollback" in tx)) {
    throw new FollowImportError(
      "transaction_required",
      "Pass the transaction, not the database.",
    );
  }
};

interface StoredFollow {
  anonymous: boolean;
  email: FollowDelivery["email"];
  followedAt: Date;
  inApp: boolean;
  unfollowedAt: Date | null;
}

/** What a row that is there already means. It is never changed. */
const existingResult = (
  row: StoredFollow,
  follow: ImportedFollow,
): ImportedFollowResult => {
  if (row.unfollowedAt !== null) {
    return { reason: "unfollowed", status: "conflict" };
  }

  return row.anonymous === follow.anonymous &&
    row.email === follow.delivery.email &&
    row.inApp === follow.delivery.inApp &&
    row.followedAt.getTime() === follow.followedAt.getTime()
    ? { status: "unchanged" }
    : { reason: "following", status: "conflict" };
};

/** The columns both follow tables store, with delivery starting now. */
const followValues = ({ anonymous, delivery, followedAt }: ImportedFollow) => {
  const now = new Date();

  return {
    anonymous,
    // Whatever was published before stays silent, also when its notification
    // or digest is still to be made.
    deliverFrom: now,
    email: delivery.email,
    followedAt,
    inApp: delivery.inApp,
    updatedAt: now,
  };
};

const unavailableChannels = async (
  c: Context,
  contextType: string,
  delivery: FollowDelivery,
): Promise<("email" | "inApp")[]> =>
  unavailableFor(await contentFollowAvailability(c, contextType), delivery);

const unavailableFor = (
  available: Awaited<ReturnType<typeof contentFollowAvailability>>,
  { email, inApp }: FollowDelivery,
): ("email" | "inApp")[] => {
  return [
    ...(available.emailModes.includes(email) ? [] : (["email"] as const)),
    ...(inApp && !available.inApp ? (["inApp"] as const) : []),
  ];
};

/** The member who follows, or a refusal. */
const requireFollower = async (
  c: Context<EnvVitNode>,
  {
    delivery,
    field,
    userId,
  }: { delivery: FollowDelivery; field: string; userId: number },
): Promise<{ id: number; roleId: number }> => {
  const [member] = await c
    .get("db")
    .select({
      emailVerified: core_users.emailVerified,
      id: core_users.id,
      roleId: core_users.roleId,
    })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .limit(1);
  checkFollower(
    member,
    !!member && !!(await findOpenAccountDeletion(c, userId)),
    delivery,
    field,
  );

  return member;
};

function checkFollower<T extends { emailVerified: boolean }>(
  member: T | undefined,
  deleting: boolean,
  delivery: FollowDelivery,
  field: string,
): asserts member is T {
  if (!member) {
    throw new FollowImportError("member_unknown", "No such member.", { field });
  }
  if (deleting) {
    throw new FollowImportError(
      "member_unavailable",
      "The account waits to be deleted.",
      { field },
    );
  }
  // Nobody signs in with an unconfirmed address, so no such member ever chose
  // this here, and the mailbox may be somebody else's.
  if (delivery.email !== "none" && !member.emailVerified) {
    throw new FollowImportError(
      "email_unconfirmed",
      "The member's email address isn't confirmed.",
      { field: "delivery.email" },
    );
  }
}

type ContentFollowTarget =
  | { access: boolean; definitionId: string; id: number; kind: "container" }
  | { id: ContentId; kind: "record"; model: AnyContentModel };

const contentTargetOf = (
  c: Context,
  { contentTypeId, itemId }: ImportedContentFollow,
): ContentFollowTarget => {
  const core = c.get("core");
  const parsed = <T extends ContentId>(id: ContentId | null): T => {
    if (id !== null) return id as T;
    throw new FollowImportError("invalid", '"itemId" isn\'t an id of it.', {
      field: "itemId",
    });
  };

  const model = findContentModel(core.contentModels, contentTypeId)?.model;
  if (model) {
    const definition = contentDefinitionOf(model);
    if (definition.follow.enabled) {
      return {
        id: parsed(parseContentId(definition.idStrategy, itemId)),
        kind: "record",
        model,
      };
    }
  }
  const container = core.contentContainers.find(
    entry => entry.definition.id === contentTypeId,
  )?.definition;
  if (container?.follow.enabled) {
    return {
      access: container.access.enabled,
      definitionId: container.id,
      id: parsed(parseContentId("serial", itemId)),
      kind: "container",
    };
  }

  throw new FollowImportError(
    "target_unsupported",
    "No installed plugin lets members follow this content type.",
    { field: "contentTypeId" },
  );
};

/**
 * Refuses a target the member can't read, by the rules that delivery and the
 * follow routes use. Locks it, so it isn't deleted before the commit, which
 * would leave the follow behind.
 */
const requireReadableTarget = async (
  c: Context,
  target: ContentFollowTarget,
  userId: number,
): Promise<void> => {
  const unknown = () =>
    new FollowImportError("target_unknown", "No such record or container.", {
      field: "itemId",
    });
  const readable = async (): Promise<boolean> => {
    const db = c.get("db");
    const actor = async () =>
      (await loadContentAccessActors(c, [userId])).get(userId) ?? {
        kind: "guest" as const,
      };

    if (target.kind === "container") {
      const [container] = await db
        .select({ id: core_content_containers.id })
        .from(core_content_containers)
        .where(
          and(
            eq(core_content_containers.id, target.id),
            eq(core_content_containers.definitionId, target.definitionId),
          ),
        )
        .for("key share");
      if (!container) throw unknown();
      if (!target.access) return true;
      const flags = await contentAccessFlagsForScopes(c, {
        actor: await actor(),
        scopes: [{ family: target.definitionId, scopeId: String(target.id) }],
      });

      return flags.canView && flags.canRead;
    }

    const { id, model } = target;
    const table: PgTable = model.table;
    const [row] = (await db
      .select()
      .from(table)
      .where(eq((model.columns as Record<string, PgColumn>).id, id))
      .for("key share")) as Record<string, unknown>[];
    if (!row) throw unknown();

    return (
      isContentBaseRowPublic(row) &&
      (await canAccessContentRecord(c, {
        action: "read",
        actor: await actor(),
        id,
        model,
      }))
    );
  };

  if (!(await readable())) {
    throw new FollowImportError(
      "target_unreadable",
      "The member can't read this.",
      { field: "itemId" },
    );
  }
};

/**
 * Lets a member follow a record or a container, such as a topic or a forum,
 * since a date in the past, inside the caller's transaction. For trusted server
 * code, such as an import script: it checks no permission of the caller, only
 * whether the member could follow it themselves. Server-only.
 *
 * **Nothing older than this call is ever delivered.** `followedAt` is shown,
 * while delivery starts now. A reply that is published later notifies the member
 * the way `delivery` says. One that is waiting in the queue or for a digest
 * doesn't. An anonymous follow is listed to nobody but the member.
 *
 * What a member did here wins. A follow that exists is never changed, and one
 * they ended isn't started again: both answer `conflict`. Look in your own
 * mapping first and say in `mapping` what it says.
 *
 * Nobody hears about it: no event, no notification and no Activity Logs entry.
 * Nothing is left to do after the commit, because no cache holds follows.
 *
 * @throws {FollowImportError} Nothing was written.
 *
 * @example
 * ```ts
 * import { insertImportedContentFollow } from "@vitnode/api/models/follow/import-follow";
 *
 * await c.get("db").transaction(async tx => {
 *   const result = await insertImportedContentFollow(c, tx, {
 *     anonymous: false,
 *     contentTypeId: "forum.topic",
 *     delivery: { email: "none", inApp: true },
 *     followedAt: new Date("2016-04-02T09:15:00Z"),
 *     itemId: topicId,
 *     mapping: "new",
 *     userId,
 *   });
 *   if (result.status === "conflict") report(result.reason);
 * });
 * ```
 */
export const insertImportedContentFollow = async (
  c: Context,
  tx: FollowDatabase,
  input: ImportedContentFollow,
): Promise<ImportedFollowResult> => {
  requireTransaction(tx);
  const follow = parseFollow(contentFollowSchema, input);
  const target = contentTargetOf(c, follow);
  const { contentTypeId, delivery, userId } = follow;
  const itemId = contentIdKey(target.id);
  const scoped = withDatabase(c, tx) as Context<EnvVitNode>;
  const t = core_content_follows;
  const existing = async (): Promise<StoredFollow | undefined> =>
    (
      await tx
        .select()
        .from(t)
        .where(
          and(
            eq(t.userId, userId),
            eq(t.contentTypeId, contentTypeId),
            eq(t.itemId, itemId),
          ),
        )
        .limit(1)
    ).at(0);

  return await withoutFollow(async () => {
    const before = await existing();
    if (before) return existingResult(before, follow);
    if (follow.mapping === "replay") {
      return { reason: "missing", status: "conflict" };
    }

    await requireFollower(scoped, { delivery, field: "userId", userId });
    await requireReadableTarget(scoped, target, userId);
    const unavailable = await unavailableChannels(
      scoped,
      contentTypeId,
      delivery,
    );

    const [inserted] = await tx
      .insert(t)
      .values({ ...followValues(follow), contentTypeId, itemId, userId })
      .onConflictDoNothing()
      .returning({ userId: t.userId });
    if (inserted) return { status: "imported", unavailable };

    // The member decided about it at this very moment.
    const raced = await existing();

    return raced
      ? existingResult(raced, follow)
      : { reason: "missing", status: "conflict" };
  });
};

interface BatchEntry {
  follow: ImportedContentFollow;
  key: string;
  target: ContentFollowTarget;
}

const followKey = ({
  contentTypeId,
  itemId,
  userId,
}: Pick<ImportedContentFollow, "contentTypeId" | "itemId" | "userId">) =>
  JSON.stringify([contentTypeId, String(itemId), userId]);

const existingFollows = async (
  tx: FollowDatabase,
  entries: readonly BatchEntry[],
): Promise<Map<string, StoredFollow>> => {
  const t = core_content_follows;
  const rows = await tx
    .select()
    .from(t)
    .where(
      or(
        ...entries.map(({ follow, target }) =>
          and(
            eq(t.userId, follow.userId),
            eq(t.contentTypeId, follow.contentTypeId),
            eq(t.itemId, contentIdKey(target.id)),
          ),
        ),
      ),
    );

  return new Map(rows.map(row => [followKey(row), row]));
};

const unreadable = () =>
  new FollowImportError("target_unreadable", "The member can't read this.", {
    field: "itemId",
  });

/** Lock every distinct target of one type before resolving its scopes. */
const lockFollowTargets = async (
  c: Context,
  entries: readonly BatchEntry[],
): Promise<Map<string, ContentAccessScopeRef[]>> => {
  const { target } = entries[0];
  const ids = [...new Set(entries.map(entry => entry.target.id))];
  const db = c.get("db");
  const unknown = () =>
    new FollowImportError("target_unknown", "No such record or container.", {
      field: "itemId",
    });

  if (target.kind === "container") {
    const t = core_content_containers;
    const rows = await db
      .select({ id: t.id })
      .from(t)
      .where(
        and(
          eq(t.definitionId, target.definitionId),
          inArray(t.id, ids.map(Number)),
        ),
      )
      .for("key share");
    if (rows.length !== ids.length) throw unknown();

    return new Map(
      rows.map(({ id }) => [
        String(id),
        target.access
          ? [{ family: target.definitionId, scopeId: String(id) }]
          : [],
      ]),
    );
  }

  const { model } = target;
  const table: PgTable = model.table;
  const columns = model.columns as Record<string, PgColumn>;
  const rows = (await db
    .select()
    .from(table)
    .where(inArray(columns.id, ids))
    .for("key share")) as Record<string, unknown>[];
  if (rows.length !== ids.length) throw unknown();
  if (!rows.every(isContentBaseRowPublic)) throw unreadable();

  return await contentRecordAccessScopes(c, model, ids);
};

const validateFollows = async (c: Context, entries: readonly BatchEntry[]) => {
  const ids = [...new Set(entries.map(({ follow }) => follow.userId))];
  const db = c.get("db");
  const members = await db
    .select({ emailVerified: core_users.emailVerified, id: core_users.id })
    .from(core_users)
    .where(inArray(core_users.id, ids));
  const byId = new Map(members.map(member => [member.id, member]));
  const t = core_users_deletions;
  const deletions = await db
    .select({ userId: t.userId })
    .from(t)
    .where(
      and(
        inArray(t.userId, ids),
        inArray(t.status, OPEN_ACCOUNT_DELETION_STATUSES),
      ),
    );
  const deleting = new Set(deletions.map(row => row.userId));
  const byType = new Map<string, BatchEntry[]>();
  for (const entry of entries) {
    const { contentTypeId, delivery, userId } = entry.follow;
    checkFollower(byId.get(userId), deleting.has(userId), delivery, "userId");
    const group = byType.get(contentTypeId) ?? [];
    group.push(entry);
    byType.set(contentTypeId, group);
  }

  const actors = await loadContentAccessActors(c, ids);
  const unavailable = new Map<string, ("email" | "inApp")[]>();
  // Each type uses a different table, on the same connection.
  for (const [type, group] of byType) {
    const scopes = await lockFollowTargets(c, group);
    const groups = new Map<BatchEntry, ContentAccessScopeRef[]>();
    for (const entry of group) {
      const refs = scopes.get(contentIdKey(entry.target.id));
      if (!refs) throw unreadable();
      groups.set(entry, refs);
    }
    const readable = await readableAccessGroups(
      c,
      groups,
      ({ follow }) => {
        const actor = actors.get(follow.userId);
        if (!actor) throw unreadable();

        return actor;
      },
      group[0].target.kind === "container",
    );
    if (!readable) throw unreadable();

    const available = await contentFollowAvailability(c, type);
    for (const { follow, key } of group) {
      unavailable.set(key, unavailableFor(available, follow.delivery));
    }
  }

  return unavailable;
};

/**
 * Import up to 1,000 distinct record or container follows in one transaction.
 * Results follow input order. Each member's own access and delivery rules
 * apply. Keep your mappings in the same transaction. Server-only.
 *
 * @throws {FollowImportError} Before writing if a follow is invalid or refused.
 * Roll back on a database error.
 *
 * @example
 * ```ts
 * const results = await insertImportedContentFollows(c, tx, follows);
 * ```
 */
export const insertImportedContentFollows = async (
  c: Context,
  tx: FollowDatabase,
  inputs: readonly ImportedContentFollow[],
): Promise<ImportedFollowResult[]> => {
  requireTransaction(tx);
  if (!Array.isArray(inputs) || inputs.length > 1000) {
    throw new FollowImportError("invalid", "Pass up to 1,000 follows.");
  }
  if (!inputs.length) return [];

  const seen = new Set<string>();
  const entries = Array.from(inputs, input => {
    const follow = parseFollow(contentFollowSchema, input);
    const target = contentTargetOf(c, follow);
    const key = followKey({ ...follow, itemId: target.id });
    if (seen.has(key)) {
      throw new FollowImportError("invalid", "A follow is named twice.");
    }
    seen.add(key);

    return { follow, key, target };
  });

  return await withoutFollow(async () => {
    const before = await existingFollows(tx, entries);
    const pending = entries.filter(
      ({ follow, key }) => !before.has(key) && follow.mapping === "new",
    );
    const results = new Map<string, ImportedFollowResult>();
    if (pending.length) {
      const unavailable = await validateFollows(withDatabase(c, tx), pending);
      const t = core_content_follows;
      const inserted = await tx
        .insert(t)
        .values(
          pending.map(({ follow, target }) => ({
            ...followValues(follow),
            contentTypeId: follow.contentTypeId,
            itemId: contentIdKey(target.id),
            userId: follow.userId,
          })),
        )
        .onConflictDoNothing()
        .returning({
          contentTypeId: t.contentTypeId,
          itemId: t.itemId,
          userId: t.userId,
        });
      for (const row of inserted) {
        const key = followKey(row);
        results.set(key, {
          status: "imported",
          unavailable: unavailable.get(key) ?? [],
        });
      }
      const raced = pending.filter(({ key }) => !results.has(key));
      if (raced.length) {
        for (const [key, row] of await existingFollows(tx, raced)) {
          before.set(key, row);
        }
      }
    }

    return entries.map(({ follow, key }): ImportedFollowResult => {
      const row = before.get(key);
      if (row) return existingResult(row, follow);

      return results.get(key) ?? { reason: "missing", status: "conflict" };
    });
  });
};

/** Refuses a member who can't be followed by `followerId`. */
const requireFollowable = async (
  c: Context<EnvVitNode>,
  { followerId, followingId }: { followerId: number; followingId: number },
): Promise<void> => {
  const field = "followingId";
  const db = c.get("db");
  const [target] = await db
    .select({ allowFollowers: core_users.allowFollowers })
    .from(core_users)
    .where(eq(core_users.id, followingId))
    .limit(1);
  if (!target) {
    throw new FollowImportError("member_unknown", "No such member.", { field });
  }
  if (await findOpenAccountDeletion(c, followingId)) {
    throw new FollowImportError(
      "member_unavailable",
      "The account waits to be deleted.",
      { field },
    );
  }
  if (!target.allowFollowers) {
    throw new FollowImportError(
      "followers_off",
      "The member doesn't accept followers.",
      { field },
    );
  }

  const pair = [followerId, followingId];
  const blocks = await db
    .select({ level: core_user_blocks.level, userId: core_user_blocks.userId })
    .from(core_user_blocks)
    .where(
      and(
        inArray(core_user_blocks.userId, pair),
        inArray(core_user_blocks.blockedUserId, pair),
      ),
    );
  // Whoever ignores a member hears nothing from them, so a follow of them
  // contradicts it. Being ignored by the member they follow doesn't.
  if (
    blocks.some(
      ({ level, userId }) => userId === followerId || level === "block",
    )
  ) {
    throw new FollowImportError(
      "blocked",
      "One of the two members shut the other out.",
      { field },
    );
  }
};

/**
 * Lets a member follow another member since a date in the past, inside the
 * caller's transaction, and counts it once for both. For trusted server code,
 * such as an import script. Server-only.
 *
 * It answers, refuses and stays quiet like {@link insertImportedContentFollow}:
 * nothing published before this call is delivered, no `user.followed` event is
 * emitted, and the member who is followed gets no notification, now or later.
 *
 * Both members stay locked for a new follow until your transaction ends, so keep
 * it short. Two transactions that write opposite follows can deadlock: roll back
 * and repeat.
 *
 * @throws {FollowImportError} Nothing was written.
 *
 * @example
 * ```ts
 * import { insertImportedMemberFollow } from "@vitnode/api/models/follow/import-follow";
 *
 * await c.get("db").transaction(async tx => {
 *   await insertImportedMemberFollow(c, tx, {
 *     anonymous: true,
 *     delivery: { email: "none", inApp: false },
 *     followedAt: new Date("2016-04-02T09:15:00Z"),
 *     followerId,
 *     followingId,
 *     mapping: "new",
 *   });
 * });
 * ```
 */
export const insertImportedMemberFollow = async (
  c: Context,
  tx: FollowDatabase,
  input: ImportedMemberFollow,
): Promise<ImportedFollowResult> => {
  requireTransaction(tx);
  const follow = parseFollow(memberFollowSchema, input);
  const { delivery, followerId, followingId } = follow;
  if (followerId === followingId) {
    throw new FollowImportError(
      "self_follow",
      "A member can't follow themselves.",
      { field: "followingId" },
    );
  }
  const scoped = withDatabase(c, tx) as Context<EnvVitNode>;
  const t = core_user_follows;
  const existing = async (): Promise<StoredFollow | undefined> =>
    (
      await tx
        .select()
        .from(t)
        .where(
          and(eq(t.followerId, followerId), eq(t.followingId, followingId)),
        )
        .limit(1)
    ).at(0);

  return await withoutFollow(async () => {
    const before = await existing();
    if (before) return existingResult(before, follow);
    if (follow.mapping === "replay") {
      return { reason: "missing", status: "conflict" };
    }

    const follower = await requireFollower(scoped, {
      delivery,
      field: "followerId",
      userId: followerId,
    });
    await requireFollowable(scoped, follow);
    const maxFollowing = await maxFollowingOf(scoped, follower);
    // One connection: a transaction runs its queries in order anyway.
    // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
    const unavailable = await unavailableChannels(
      scoped,
      MEMBER_FOLLOW_CONTEXT_TYPE,
      delivery,
    );

    // A savepoint: only the locked counter can hold parallel follows to the
    // limit, and by then the follow is written.
    return await tx.transaction(async nested => {
      const [inserted] = await nested
        .insert(t)
        .values({ ...followValues(follow), followerId, followingId })
        .onConflictDoNothing()
        .returning({ followerId: t.followerId });
      if (!inserted) {
        const raced = await existing();

        return raced
          ? existingResult(raced, follow)
          : { reason: "missing", status: "conflict" };
      }

      const following = await shiftMemberFollowCounters(nested, follow, 1);
      if (maxFollowing !== null && following > maxFollowing) {
        throw new FollowImportError(
          "follow_limit",
          "The member's roles allow no more follows.",
          { field: "followerId" },
        );
      }

      return { status: "imported", unavailable };
    });
  });
};
