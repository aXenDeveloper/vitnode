import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import type { ContentId } from "@/content/ids";
import type { FollowDelivery } from "@/lib/notifications/follow";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import { loadContentAccessActors } from "@/content/access/server/actor";
import {
  canAccessContentRecord,
  contentAccessFlagsForScopes,
} from "@/content/access/server/decide";
import { contentIdKey, parseContentId } from "@/content/ids";
import {
  type AnyContentModel,
  contentDefinitionOf,
  findContentModel,
} from "@/content/server/model";
import { contentFollowAvailability } from "@/content/server/notifications/follow-delivery";
import { isContentBaseRowPublic } from "@/content/server/visibility";
import { core_content_containers } from "@/database/content-containers";
import { core_content_follows } from "@/database/content-follows";
import { core_user_blocks } from "@/database/user-blocks";
import { core_user_follows } from "@/database/user-follows";
import { core_users } from "@/database/users";
import { findOpenAccountDeletion } from "@/lib/account-deletion/requests";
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
  { email, inApp }: FollowDelivery,
): Promise<("email" | "inApp")[]> => {
  const available = await contentFollowAvailability(c, contextType);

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
  if (!member) {
    throw new FollowImportError("member_unknown", "No such member.", { field });
  }
  if (await findOpenAccountDeletion(c, userId)) {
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

  return member;
};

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
