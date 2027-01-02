import type { Context } from "hono";

import { inArray } from "drizzle-orm";
import { z } from "zod";

import type { ContentHistoricalStateCode } from "../errors";
import type { ContentActor } from "../revisions";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentDatabase } from "./service";

import { core_users } from "../../database/users";
import {
  CONTENT_HIDDEN_REASON_MAX_LENGTH,
  CONTENT_HISTORICAL_STATE_CODES,
} from "../const";
import { ContentHistoricalStateError } from "../errors";
import { CONTENT_SERIAL_MAX } from "../ids";
import { findContentModel } from "./model";

/** When a moderator, or the author, hid or closed a record, and who it was. */
export interface ContentHistoricalAction {
  /** The time it happened. An unknown time can't be stored, so decide on one. */
  at: Date;
  /**
   * The member's `core_users` id, or `null` when nobody knows who it was. Only
   * moderators can then undo it. With the author's own id, the author can too.
   */
  by: null | number;
}

/**
 * When an older record was written, edited and published, and whether it was
 * hidden or closed. Leaving a key out means the same as `null`: it didn't
 * happen, or isn't known.
 *
 * A `Date` is one moment, so convert the source's local times first. It keeps
 * milliseconds. No date may be in the future.
 */
export interface ContentHistoricalState {
  /** Closed to new comments. Needs `close` and a `publishedAt` no later than it. */
  closed?: ContentHistoricalAction | null;
  /** When it was written. Always required: the import time is never used instead. */
  createdAt: Date;
  /** Hidden by moderation. Needs `visibility`. */
  hidden?:
    | (ContentHistoricalAction & {
        /** Shown to the author and to moderators. At most 500 characters. */
        reason?: null | string;
      })
    | null;
  /**
   * When readers could first see it. A date publishes the record, `null` leaves
   * a draft. Needs `publication`.
   */
  publishedAt?: Date | null;
  /**
   * The last edit. Without one the record counts as never edited, and stores
   * `publishedAt`, or `createdAt` for a draft. Hiding or closing it later is
   * not an edit.
   */
  updatedAt?: Date | null;
}

/** Options of `createHistorical` on both content services. */
export interface ContentHistoricalCreateOptions {
  /**
   * Who runs the import, for the revision and the audit log. Not the author:
   * that is a field of the record.
   */
  actor: ContentActor;
  state: ContentHistoricalState;
  /** Join an existing transaction instead of opening one. */
  tx?: ContentDatabase;
}

/** A checked {@link ContentHistoricalState}, ready for the insert. */
export interface ResolvedContentHistoricalState {
  auditMetadata: Record<string, unknown>;
  /** The generated columns this content type has. */
  columns: Record<string, unknown>;
  /** The plugin that registers the content type. */
  pluginId: string;
  published: boolean;
}

// An ISO date with an earlier year can't be cast back to a `timestamp`.
const moment = z.date().min(new Date("0001-01-01T00:00:00.000Z"));
const action = {
  at: moment,
  by: z.number().int().positive().max(CONTENT_SERIAL_MAX).nullable(),
};

const historicalStateSchema = z.strictObject({
  closed: z.strictObject(action).nullish(),
  createdAt: moment,
  hidden: z
    .strictObject({
      ...action,
      reason: z
        .string()
        .trim()
        .max(CONTENT_HIDDEN_REASON_MAX_LENGTH)
        .transform(reason => (reason === "" ? null : reason))
        .nullish(),
    })
    .nullish(),
  publishedAt: moment.nullish(),
  updatedAt: moment.nullish(),
});

const refusal = (
  definition: AnyContentTypeDefinition,
  code: ContentHistoricalStateCode,
  field: null | string,
  message: string,
) =>
  new ContentHistoricalStateError(message, {
    code,
    contentTypeId: definition.id,
    field,
  });

/**
 * Checks a historical state against the content type and the clock, and turns
 * it into column values. Runs before any query.
 *
 * @throws {ContentHistoricalStateError}
 */
export const resolveContentHistoricalState = (
  c: Context,
  definition: AnyContentTypeDefinition,
  state: ContentHistoricalState,
): ResolvedContentHistoricalState => {
  const codes = CONTENT_HISTORICAL_STATE_CODES;

  // Its mentions and the work that is left are stored under that plugin.
  const pluginId = findContentModel(
    c.get("core")?.contentModels ?? [],
    definition.id,
  )?.pluginId;
  if (pluginId === undefined) {
    throw refusal(
      definition,
      codes.unsupported,
      null,
      "No installed plugin registers this content type.",
    );
  }

  if (definition.localization.enabled) {
    throw refusal(
      definition,
      codes.unsupported,
      null,
      "A localized content type also has dates per translation, which a historical create does not write.",
    );
  }

  const parsed = historicalStateSchema.safeParse(state);
  if (!parsed.success) {
    const [issue] = parsed.error.issues;
    const field = issue.path.join(".") || null;

    throw refusal(
      definition,
      codes.stateInvalid,
      field,
      field === null ? issue.message : `"${field}": ${issue.message}`,
    );
  }

  const { closed, createdAt, hidden, publishedAt, updatedAt } = parsed.data;
  const features = [
    ["publishedAt", publishedAt, "publication", definition.publication.enabled],
    ["hidden", hidden, "visibility", definition.visibility.enabled],
    ["closed", closed, "close", definition.close.enabled],
  ] as const;
  for (const [field, value, option, enabled] of features) {
    if (value && !enabled) {
      throw refusal(
        definition,
        codes.unsupported,
        field,
        `"${field}" needs \`${option}: true\` on the content type.`,
      );
    }
  }

  const dates = [
    ["createdAt", createdAt],
    ["updatedAt", updatedAt],
    ["publishedAt", publishedAt],
    ["hidden.at", hidden?.at],
    ["closed.at", closed?.at],
  ] as const;
  const now = new Date();
  for (const [field, date] of dates) {
    if (!date) continue;
    if (date > now) {
      throw refusal(
        definition,
        codes.dateInFuture,
        field,
        `"${field}" is in the future.`,
      );
    }
    if (date < createdAt) {
      throw refusal(
        definition,
        codes.stateConflict,
        field,
        `"${field}" is earlier than "createdAt".`,
      );
    }
  }
  // Only a published record can be closed, by a moderator or its author.
  if (closed && (!publishedAt || closed.at < publishedAt)) {
    throw refusal(
      definition,
      codes.stateConflict,
      "closed.at",
      publishedAt
        ? '"closed.at" is earlier than "publishedAt".'
        : '"closed" needs a "publishedAt". A record that was never published can\'t be closed.',
    );
  }

  const stored = {
    createdAt,
    // The last write of an unedited record is the one that published it.
    updatedAt: updatedAt ?? publishedAt ?? createdAt,
    ...(definition.publication.enabled
      ? { publishedAt: publishedAt ?? null }
      : {}),
    ...(definition.visibility.enabled
      ? { hiddenAt: hidden?.at ?? null, hiddenBy: hidden?.by ?? null }
      : {}),
    ...(definition.close.enabled
      ? { closedAt: closed?.at ?? null, closedBy: closed?.by ?? null }
      : {}),
  };

  return {
    // One entry stands for the whole state: no separate publish, hide or close
    // happened here. Without the reason, like the entry of an ordinary hide.
    auditMetadata: {
      historical: true,
      ...Object.fromEntries(
        Object.entries(stored).filter(([, value]) => value !== null),
      ),
    },
    columns: {
      ...stored,
      ...(definition.publication.enabled
        ? { status: publishedAt ? "published" : "draft" }
        : {}),
      ...(definition.visibility.enabled
        ? { hiddenReason: hidden?.reason ?? null }
        : {}),
    },
    pluginId,
    published: Boolean(publishedAt),
  };
};

/**
 * Makes sure the members named as having hidden or closed the record exist,
 * and still do at the commit. Postgres would refuse the insert too, but that
 * aborts the caller's transaction.
 *
 * @throws {ContentHistoricalStateError}
 */
export const lockContentHistoricalUsers = async (
  tx: ContentDatabase,
  definition: AnyContentTypeDefinition,
  state: ResolvedContentHistoricalState | ResolvedContentHistoricalState[],
): Promise<void> => {
  const states = Array.isArray(state) ? state : [state];
  const named = states.flatMap(({ columns }) =>
    (
      [
        ["hidden.by", columns.hiddenBy],
        ["closed.by", columns.closedBy],
      ] as const
    ).flatMap(([field, id]) => (typeof id === "number" ? [{ field, id }] : [])),
  );
  if (named.length === 0) return;

  const rows = await tx
    .select({ id: core_users.id })
    .from(core_users)
    .where(
      inArray(
        core_users.id,
        named.map(({ id }) => id),
      ),
    )
    .for("key share");
  const missing = named.find(({ id }) => !rows.some(row => row.id === id));
  if (missing) {
    throw refusal(
      definition,
      CONTENT_HISTORICAL_STATE_CODES.userMissing,
      missing.field,
      `"${missing.field}" names a member that does not exist. Pass \`null\` when it is not known who it was.`,
    );
  }
};
