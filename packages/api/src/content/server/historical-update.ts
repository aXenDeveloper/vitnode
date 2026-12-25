import type { Context } from "hono";

import { inArray } from "drizzle-orm";
import { isDeepStrictEqual } from "node:util";

import type { ContentHistoricalUpdateCode } from "../errors";
import type { ContentId } from "../ids";
import type { ContentActor } from "../revisions";
import type { AnyContentTypeDefinition, ContentFieldKind } from "../types";
import type { ContentHistoricalMaintenance } from "./historical-effects";
import type { RegisteredContentModel } from "./model";
import type { ContentRevisionsModel } from "./revisions-model";
import type { ContentDatabase } from "./service";

import { core_files } from "../../database/files";
import { hasNoRequest } from "../../lib/request-scope";
import { richTextFileIdsOf } from "../access/server/files";
import {
  findPendingContentSubmission,
  refreshContentSubmissionValues,
} from "../approvals/server/submissions";
import { CONTENT_HISTORICAL_UPDATE_CODES } from "../const";
import { ContentHistoricalUpdateError } from "../errors";
import { parseContentId } from "../ids";
import { contentDefinitionOf, findContentModel } from "./model";
import { contentPublicWriteValues } from "./public-write-values";

/** Options of `updateHistorical` on the editorial service. */
export interface ContentHistoricalUpdateOptions {
  /** Who runs the correction, for the revision and the audit log. */
  actor: ContentActor;
  /**
   * The `revisionId` that `createHistorical`, or the last `updateHistorical`,
   * returned for this record. Take it from your own map of what you imported:
   * it says that the record is yours and which text you planned against.
   */
  expectedRevisionId: number;
  /** The transaction that also updates your map. */
  tx: ContentDatabase;
}

/** The newest revision of a record. */
export interface ContentHistoricalCurrent {
  revisionId: number;
  version: number;
}

/**
 * - `applied`: the record was corrected. Store `revisionId` in your map and do
 *   `maintenance` after the commit, like that of `createHistorical`.
 * - `unchanged`: the record already holds these values. Nothing was written.
 * - `conflict`: nothing was written.
 *   - `revision_changed`: `expectedRevisionId` isn't the newest revision.
 *     Somebody edited, hid, moved or restored the record since, and their
 *     version stays.
 *   - `not_imported`: an import didn't write that revision.
 *   - `edit_pending`: a member's edit of it waits for approval, and a new
 *     version would make that edit impossible to approve.
 *   - `record_gone`: it doesn't exist, or it was deleted.
 */
export type ContentHistoricalUpdateResult =
  | {
      current: ContentHistoricalCurrent | null;
      reason: "edit_pending" | "not_imported" | "revision_changed";
      status: "conflict";
    }
  | { current: ContentHistoricalCurrent | null; status: "unchanged" }
  | { current: null; reason: "record_gone"; status: "conflict" }
  | {
      maintenance: ContentHistoricalMaintenance;
      revisionId: number;
      status: "applied";
      version: number;
    };

/**
 * What a correction may set: the words and plain values of a record. An allow
 * list, so a new kind of field starts out protected. Who wrote a record, where
 * it is filed, what it hangs off, its address, its tags and its file fields
 * decide who may read or edit it.
 */
const CORRECTABLE_KINDS: ReadonlySet<ContentFieldKind> = new Set([
  "boolean",
  "dateTime",
  "enum",
  "group",
  "number",
  "richText",
  "text",
  "textarea",
]);

const refusal = (
  definition: AnyContentTypeDefinition,
  code: ContentHistoricalUpdateCode,
  field: null | string,
  message: string,
) =>
  new ContentHistoricalUpdateError(message, {
    code,
    contentTypeId: definition.id,
    field,
  });

/**
 * Refuses a call that may not correct anything, whatever the record is. Runs
 * before any query.
 *
 * @throws {ContentHistoricalUpdateError}
 */
export const assertContentHistoricalUpdate = (
  c: Context,
  tx: ContentDatabase,
  definition: AnyContentTypeDefinition,
  values: object,
): RegisteredContentModel => {
  const codes = CONTENT_HISTORICAL_UPDATE_CODES;

  // An edit that leaves no "edited" mark must never be one request away.
  if (!hasNoRequest(c)) {
    throw refusal(
      definition,
      codes.requestContext,
      null,
      "An imported record can only be corrected in `withServerContext`, never in an HTTP request.",
    );
  }
  // Without a transaction the lock on the record would end at once.
  if (!("rollback" in tx)) {
    throw refusal(
      definition,
      codes.transactionRequired,
      null,
      "Pass the transaction, not the database.",
    );
  }

  const registered = findContentModel(
    c.get("core")?.contentModels ?? [],
    definition.id,
  );
  if (!registered) {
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
      "Records of a localized content type can't be imported, so there is nothing to correct.",
    );
  }

  for (const name of Object.keys(values)) {
    const kind = Object.hasOwn(definition.fields, name)
      ? definition.fields[name].kind
      : undefined;
    if (kind === undefined || !CORRECTABLE_KINDS.has(kind)) {
      throw refusal(
        definition,
        codes.fieldProtected,
        name,
        `A correction can't set "${name}". It only sets text, rich text and plain values.`,
      );
    }
  }

  return registered;
};

/**
 * The names of `values` whose document the record doesn't hold yet, and of
 * every other value. An ordinary save takes any document as new, but a repeated
 * correction has to change nothing. Postgres reorders the keys of a stored
 * document, so their order doesn't count.
 */
export const contentHistoricalChanges = (
  definition: AnyContentTypeDefinition,
  { current, values }: Record<"current" | "values", Record<string, unknown>>,
): string[] =>
  Object.keys(values).filter(
    name =>
      values[name] !== undefined &&
      !(
        definition.fields[name].kind === "richText" &&
        isDeepStrictEqual(
          // As Postgres stores it, without `undefined` keys, which
          // `structuredClone` would keep.
          // react-doctor-disable-next-line react-doctor/no-json-parse-stringify-clone
          JSON.parse(JSON.stringify(values[name])),
          current[name],
        )
      ),
  );

/**
 * Why the record is no longer what the caller's import wrote last, or `null`
 * when it still is. Call it under the record's lock.
 */
export const findContentHistoricalConflict = async (
  tx: ContentDatabase,
  {
    current,
    definition,
    expectedRevisionId,
    itemId,
    revisions,
    version,
  }: {
    current: ContentHistoricalCurrent | null;
    definition: AnyContentTypeDefinition;
    expectedRevisionId: number;
    itemId: ContentId;
    revisions: ContentRevisionsModel;
    /** The record's own version. */
    version: number;
  },
): Promise<"edit_pending" | "not_imported" | "revision_changed" | null> => {
  if (
    current?.revisionId !== expectedRevisionId ||
    current.version !== version
  ) {
    return "revision_changed";
  }
  const revision = await revisions.findById(itemId, current.revisionId, tx);
  if (revision?.snapshot.historical !== true) return "not_imported";

  const pending = definition.publicWrite.enabled
    ? await findPendingContentSubmission(tx, definition, itemId)
    : null;

  return pending?.kind === "edit" ? "edit_pending" : null;
};

/**
 * Checks the files a corrected document names for the first time, and keeps
 * them from being deleted until the transaction ends.
 *
 * Somebody else's private file needs `bindContentAttachment` afterwards, so a
 * field that can't hold confirmations refuses it: on a type only staff write,
 * naming the file would already open it to every reader.
 *
 * @throws {ContentHistoricalUpdateError}
 */
export const assertContentHistoricalFiles = async (
  tx: ContentDatabase,
  definition: AnyContentTypeDefinition,
  {
    current,
    patch,
  }: { current: Record<string, unknown>; patch: Record<string, unknown> },
): Promise<void> => {
  const codes = CONTENT_HISTORICAL_UPDATE_CODES;
  const added = Object.entries(patch).flatMap(([field, value]) =>
    definition.fields[field]?.kind === "richText"
      ? [
          ...richTextFileIdsOf(value).difference(
            richTextFileIdsOf(current[field]),
          ),
        ].map(id => ({ field, id }))
      : [],
  );
  if (added.length === 0) return;

  // Postgres would refuse a larger number, and that aborts the transaction.
  const ids = [...new Set(added.map(({ id }) => id))].filter(
    id => parseContentId("serial", id) === id,
  );
  const rows =
    ids.length === 0
      ? []
      : await tx
          .select({
            id: core_files.id,
            userId: core_files.userId,
            visibility: core_files.visibility,
          })
          .from(core_files)
          .where(inArray(core_files.id, ids))
          .for("key share");
  const byId = new Map(rows.map(row => [row.id, row]));
  const { ownerField } = definition.publicWrite;
  const owner = ownerField === null ? null : current[ownerField];
  const confirmable = new Set<string>(
    definition.provenance.fileBindings?.fields,
  );

  for (const { field, id } of added) {
    const file = byId.get(id);
    if (!file) {
      throw refusal(
        definition,
        codes.fileMissing,
        field,
        `File ${id} does not exist, so "${field}" can't name it.`,
      );
    }
    if (
      file.visibility === "private" &&
      !confirmable.has(field) &&
      (file.userId === null || file.userId !== owner)
    ) {
      throw refusal(
        definition,
        codes.fileNotConfirmable,
        field,
        `File ${id} is private and not the author's. Confirming it needs \`attachmentBindings: true\` on "${field}".`,
      );
    }
  }
};

/**
 * Shows moderators a corrected draft as it is now, the way its author's own
 * edits do.
 */
export const refreshContentHistoricalSubmission = async (
  c: Context,
  tx: ContentDatabase,
  { model }: RegisteredContentModel,
  itemId: ContentId,
  row: Record<string, unknown>,
): Promise<void> => {
  const definition = contentDefinitionOf(model);
  if (!definition.publicWrite.enabled) return;
  const pending = await findPendingContentSubmission(tx, definition, itemId);
  if (pending?.kind !== "create") return;

  await refreshContentSubmissionValues(
    tx,
    pending.id,
    await contentPublicWriteValues(c, model, row, tx),
  );
};
