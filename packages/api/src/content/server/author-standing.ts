import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context, MiddlewareHandler } from "hono";

import { eq } from "drizzle-orm";

import type { ContentAuthorStanding } from "../../lib/moderation/sanctions/policy";
import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { AnyContentModel, ContentModel } from "./model";
import type { ContentDatabase } from "./service";

import {
  contentAuthorStanding,
  lockContentAuthorStanding,
} from "../../lib/moderation/sanctions/load";
import { findPendingContentSubmission } from "../approvals/server/submissions";
import { CONTENT_PUBLIC_WRITE_ISSUE_CODES } from "../const";
import { ContentPublicWriteDenied } from "../errors";
import { parseContentId } from "../ids";
import { contentDefinitionOf } from "./model";
import { throwContentPublicWriteError } from "./public-write-routes";

/**
 * What an AdminCP write does to a record: `create` a draft, `edit` it - also by
 * moving it or showing it again - or `publish` it, now or later.
 */
export type ContentAdminWriteAction = "create" | "edit" | "publish";

type Refusal = "approvalRequired" | "postingRestricted";

/** The column naming a record's author, when it has one on its own table. */
const authorColumnOf = (
  definition: AnyContentTypeDefinition,
  columns: Record<string, PgColumn>,
): null | PgColumn => {
  const field =
    definition.publicWrite.ownerField ??
    (definition.search.enabled ? definition.search.authorField : null);

  return field ? (columns[field] ?? null) : null;
};

interface AdminRecord {
  draft: boolean;
  /** Also `true` for a record without an author, as nothing says otherwise. */
  own: boolean;
}

const readRecord = async <TDefinition extends AnyContentTypeDefinition>(
  db: Pick<ContentDatabase, "select">,
  model: ContentModel<TDefinition>,
  {
    id,
    lock = false,
    userId,
  }: { id: ContentId; lock?: boolean; userId: number },
): Promise<AdminRecord | null> => {
  const { definition } = model;
  const columns = model.columns as Record<string, PgColumn>;
  const table: PgTable = model.table;
  const author = authorColumnOf(definition, columns);
  const query = db
    .select({
      id: columns.id,
      ...(author ? { author } : {}),
      ...(definition.publication.enabled ? { status: columns.status } : {}),
    })
    .from(table)
    .where(eq(columns.id, id))
    .limit(1);
  const [row] = lock ? await query.for("update") : await query;

  return row
    ? { draft: row.status === "draft", own: !author || row.author === userId }
    : null;
};

/**
 * Whether the record is a new one of theirs that a sanction sent to review and
 * that still waits. A pending edit does not count: publishing does not apply it.
 */
const isForcedSubmission = async (
  db: ContentDatabase,
  definition: AnyContentTypeDefinition,
  { id, userId }: { id: ContentId; userId: number },
): Promise<boolean> => {
  if (!definition.publicWrite.enabled) return false;
  const pending = await findPendingContentSubmission(db, definition, id);

  return (
    pending?.kind === "create" &&
    pending.authorId === userId &&
    pending.requirement !== null
  );
};

/**
 * {@link isForcedSubmission} for a publication that `userId` booked and that the
 * system carries out now, in its transaction. Locks the record.
 */
export const isForcedScheduledPublication = async (
  tx: ContentDatabase,
  model: AnyContentModel,
  { id, userId }: { id: ContentId; userId: number },
): Promise<boolean> => {
  const definition = contentDefinitionOf(model);
  if (!definition.publicWrite.enabled) return false;
  const columns = model.columns as Record<string, PgColumn>;
  const table: PgTable = model.table;
  await tx
    .select({ id: columns.id })
    .from(table)
    .where(eq(columns.id, id))
    .limit(1)
    .for("update");

  return await isForcedSubmission(tx, definition, { id, userId });
};

/**
 * The rule both checks below apply. The AdminCP has no approval queue, so what
 * would need one is refused there: another person publishes it. Records somebody
 * else wrote are untouched.
 */
const refusalOf = ({
  action,
  definition,
  record,
  standing,
}: {
  action: ContentAdminWriteAction;
  definition: AnyContentTypeDefinition;
  /** `null` for a new record, and for one that does not exist. */
  record: AdminRecord | null;
  standing: ContentAuthorStanding;
}): null | Refusal => {
  if (standing === "allowed") return null;
  if (action === "create") {
    if (standing === "refused") return "postingRestricted";

    // A new record is a draft wherever there are drafts.
    return definition.publication.enabled ? null : "approvalRequired";
  }
  if (!record?.own) return null;
  if (standing === "refused") return "postingRestricted";

  return action === "publish" || !record.draft ? "approvalRequired" : null;
};

const refuse = (
  definition: AnyContentTypeDefinition,
  action: ContentAdminWriteAction,
  issue: Refusal,
): never =>
  throwContentPublicWriteError(
    new ContentPublicWriteDenied({
      contentTypeId: definition.id,
      issue: CONTENT_PUBLIC_WRITE_ISSUE_CODES[issue],
      reason: "forbidden",
    }),
    {
      action: action === "create" ? "create" : "update",
      contentTypeId: definition.id,
    },
  );

/**
 * Keeps the AdminCP from being a way around a sanction on staff, before the
 * route does any work. The write decides again, see {@link writeContentAsAdmin}:
 * a sanction may start or end in between.
 *
 * A new record that a sanction sent to review keeps waiting for another person
 * once the sanction is over, as in `decideContentSubmission`: its author cannot
 * publish it here either.
 *
 * Runs after the route's permission check. Requests of staff without a sanction
 * pass with one read, and publishing with two.
 */
export const contentAdminAuthorGuard =
  <TDefinition extends AnyContentTypeDefinition>(
    model: ContentModel<TDefinition>,
    action: ContentAdminWriteAction,
  ): MiddlewareHandler =>
  async (c, next) => {
    const userId = c.get("admin")?.user.id;
    if (userId === undefined) {
      await next();

      return;
    }

    const { definition } = model;
    const id =
      action === "create"
        ? null
        : parseContentId(definition.idStrategy, c.req.param("id") ?? "");
    if (
      action === "publish" &&
      id !== null &&
      (await isForcedSubmission(c.get("db"), definition, { id, userId }))
    ) {
      refuse(definition, action, "approvalRequired");
    }

    const standing = await contentAuthorStanding(c, userId);
    const record =
      standing === "allowed" || id === null
        ? null
        : await readRecord(c.get("db"), model, { id, userId });
    const refusal = refusalOf({ action, definition, record, standing });
    if (refusal) refuse(definition, action, refusal);
    await next();
  };

/**
 * Runs an AdminCP write in one transaction, after deciding there whether the
 * admin's sanctions allow it. {@link contentAdminAuthorGuard} may have read them
 * just before one was applied; here they cannot change until the write commits.
 *
 * Locks in the order of `lockContentAuthorStanding`: the admin, their roles,
 * what `lockFirst` takes, then the record. The record's submission is read, not
 * locked: one only opens while its record is locked, and deciding on one locks
 * it before the record. The author is looked at again after the write, so nobody
 * takes over a record they may not write.
 *
 * A refusal rolls back everything `write` did, so pass its `tx` on to every
 * service, and run events, indexing and revalidation once this returns.
 *
 * @throws {HTTPException} `403` with `posting_restricted` or `approval_required`.
 */
export const writeContentAsAdmin = async <
  TDefinition extends AnyContentTypeDefinition,
  TResult,
>(
  c: Context,
  model: ContentModel<TDefinition>,
  {
    action,
    id = null,
    lockFirst,
  }: {
    action: ContentAdminWriteAction;
    /** The record; leave it out for `create`. */
    id?: ContentId | null;
    /** Rows other than content that `write` locks before the record. */
    lockFirst?: (tx: ContentDatabase) => Promise<unknown>;
  },
  write: (tx: ContentDatabase) => Promise<TResult>,
): Promise<TResult> =>
  await c.get("db").transaction(async tx => {
    // The system is no admin: it has no sanctions and no records of its own.
    const userId = c.get("admin")?.user.id;
    if (userId === undefined) return await write(tx);

    const { definition } = model;
    const standing = await lockContentAuthorStanding(tx, userId);
    await lockFirst?.(tx);
    const decide = (record: AdminRecord | null) => {
      const refusal = refusalOf({ action, definition, record, standing });
      if (refusal) refuse(definition, action, refusal);
    };

    if (id === null) {
      decide(null);

      return await write(tx);
    }

    const restricted = standing !== "allowed";
    if (restricted || action === "publish") {
      decide(await readRecord(tx, model, { id, lock: true, userId }));
    }
    if (
      action === "publish" &&
      (await isForcedSubmission(tx, definition, { id, userId }))
    ) {
      refuse(definition, action, "approvalRequired");
    }

    const result = await write(tx);
    if (restricted && action === "edit") {
      decide(await readRecord(tx, model, { id, userId }));
    }

    return result;
  });
