import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, eq, isNull } from "drizzle-orm";

import type { ContentProvenanceCode } from "../errors";
import type { ContentId } from "../ids";
import type { RichTextNode } from "../rich-text/document";
import type { AnyContentTypeDefinition } from "../types";
import type { AnyContentModel } from "./model";
import type { ContentHistoricalAttribution } from "./provenance-input";
import type { ContentDatabase } from "./service";

import { core_files } from "../../database/files";
import { contentAccessAttachmentSupport } from "../access/server/attachments";
import { richTextUploadFileIdsOf } from "../access/server/files";
import { CONTENT_PROVENANCE_CODES } from "../const";
import { ContentEngineError, ContentProvenanceError } from "../errors";
import { parseContentId } from "../ids";
import { resolveContentLanguage } from "./language-resolver";
import { contentDefinitionOf, findContentModel } from "./model";
import { contentHistoricalAttributionSchema } from "./provenance-input";

/** One field of one saved record. */
export interface ContentAttributionTarget {
  /** The id of a registered content type, such as `forum.comment`. */
  contentTypeId: string;
  /** A user field with `historicalAttribution: true`. */
  field: string;
  /** A number for `serial` ids, a string for `bigint` and `uuid`. */
  itemId: ContentId;
}

/** One rich-text field of one saved record, in one language when it is localized. */
export interface ContentAttachmentTarget {
  /** The id of a registered content type, such as `forum.comment`. */
  contentTypeId: string;
  /** A rich-text field with `attachmentBindings: true`. */
  field: string;
  /** A number for `serial` ids, a string for `bigint` and `uuid`. */
  itemId: ContentId;
  /** Required for a localized field, refused for a shared one. */
  locale?: string;
}

export interface ContentProvenanceWriteOptions {
  /**
   * Replace a state that differs from the request, but only while it is still
   * the one with this revision. Take the number from the `current.revision` of
   * a `conflict` that somebody (or a rule of yours) has looked at. Never read
   * it and retry automatically: that is what brings an erased name back.
   */
  expectedRevision?: number;
}

/** What is stored for an attribution. */
export interface ContentStoredAttribution {
  /** `null` when it was removed. */
  attribution: ContentHistoricalAttribution | null;
  /** Goes up by one on every change. */
  revision: number;
}

/** What is stored for a confirmed attachment. */
export interface ContentStoredAttachmentBinding {
  /** Goes up by one on every change. */
  revision: number;
  /** When it was withdrawn, or `null` while it is in force. */
  revokedAt: Date | null;
}

/**
 * - `applied`: the write changed something. Run your follow-ups after commit.
 * - `unchanged`: the stored state already was the requested one. Nothing was
 *   written, so there is nothing to follow up.
 * - `conflict`: nothing was written. `author_linked` means the record has an
 *   account now; `state_changed` means `current` differs from the request;
 *   `anonymized` means the author was anonymized, which can't be undone.
 */
export type ContentAttributionResult =
  | {
      /** `null` when there was nothing to remove. */
      current: ContentStoredAttribution | null;
      status: "applied" | "unchanged";
    }
  | {
      current: ContentStoredAttribution | null;
      reason: "anonymized" | "author_linked" | "state_changed";
      status: "conflict";
    };

/** The same three outcomes as {@link ContentAttributionResult}, for a file. */
export type ContentAttachmentBindingResult =
  | {
      /** `null` when there was nothing to withdraw. */
      current: ContentStoredAttachmentBinding | null;
      status: "applied" | "unchanged";
    }
  | {
      current: ContentStoredAttachmentBinding | null;
      reason: "state_changed";
      status: "conflict";
    };

type Refuse = (code: ContentProvenanceCode, message: string) => never;

interface ResolvedTarget {
  definition: AnyContentTypeDefinition;
  itemId: ContentId;
  model: AnyContentModel;
  refuse: Refuse;
}

const resolveTarget = (
  c: Context,
  target: ContentAttributionTarget,
): ResolvedTarget => {
  const refuse: Refuse = (code, message) => {
    throw new ContentProvenanceError(message, {
      code,
      contentTypeId: target.contentTypeId,
      field: target.field,
      itemId: target.itemId,
    });
  };

  const registered = findContentModel(
    c.get("core")?.contentModels ?? [],
    target.contentTypeId,
  );
  if (!registered) {
    return refuse(
      CONTENT_PROVENANCE_CODES.contentTypeUnknown,
      "No installed plugin registers this content type.",
    );
  }

  const { model } = registered;
  const definition = contentDefinitionOf(model);
  const itemId = parseContentId(definition.idStrategy, target.itemId);
  if (itemId === null) {
    return refuse(
      CONTENT_PROVENANCE_CODES.idInvalid,
      `Expected a ${definition.idStrategy} record identifier.`,
    );
  }

  return { definition, itemId, model, refuse };
};

/**
 * Locks the record the way every write of it does and reads `column` as it
 * stands in this transaction, so a record created a statement ago is found and
 * an account assigned or deleted meanwhile is waited for.
 */
const lockRecord = async (
  tx: ContentDatabase,
  { itemId, model, refuse }: ResolvedTarget,
  column?: PgColumn,
): Promise<unknown> => {
  const table: PgTable = model.table;
  const { id } = model.columns as Record<string, PgColumn>;
  const [row] = await tx
    .select({ id, value: column ?? id })
    .from(table)
    .where(eq(id, itemId))
    .limit(1)
    .for("update");
  if (!row) {
    return refuse(
      CONTENT_PROVENANCE_CODES.recordMissing,
      "This record does not exist.",
    );
  }

  return row.value;
};

const storedAttribution = ({
  name,
  revision,
  state,
}: {
  name: null | string;
  revision: number;
  state: "withdrawn" | ContentHistoricalAttribution["type"];
}): ContentStoredAttribution => {
  if (state === "withdrawn") return { attribution: null, revision };
  if (state !== "guest") return { attribution: { type: state }, revision };
  if (name === null) {
    throw new ContentEngineError("A stored guest attribution has no name.");
  }

  return { attribution: { name, type: "guest" }, revision };
};

const isSameAttribution = (
  left: ContentHistoricalAttribution | null,
  right: ContentHistoricalAttribution | null,
): boolean =>
  left?.type === right?.type &&
  (left?.type === "guest" ? left.name : null) ===
    (right?.type === "guest" ? right.name : null);

const parseAttribution = (
  value: ContentHistoricalAttribution | null,
  refuse: Refuse,
): ContentHistoricalAttribution | null => {
  if (value === null) return null;

  const parsed = contentHistoricalAttributionSchema.safeParse(value);
  if (parsed.success) return parsed.data;

  const [issue] = parsed.error.issues;

  // Only this schema's own words. The rejected value may be an email address.
  return refuse(
    CONTENT_PROVENANCE_CODES.attributionInvalid,
    issue?.path[0] === "name"
      ? `The guest name ${issue.code === "invalid_type" ? "is not text" : issue.message}.`
      : 'Expected `{ type: "guest", name }`, `{ type: "deleted" }`, `{ type: "anonymous" }`, `{ type: "unknown" }` or `null`, with no other keys.',
  );
};

/**
 * Says who wrote a record that has no account, or removes that with `null`.
 * For server code that brings in older content, inside the transaction that
 * writes the content. Server-only: no route, form or revision reaches it.
 *
 * The record keeps its dates, its version and its author field. Nobody becomes
 * its owner, whatever name it carries.
 *
 * Repeating a call is safe: the same value answers `unchanged`. A stored value
 * that differs is never overwritten - the call answers `conflict` with the
 * `current` state, which is also what a replayed import gets after the name was
 * removed or anonymized. Two changes only take a name away, so they need no
 * revision: `null`, and `anonymous` over a guest's name. For anything else,
 * decide first and then pass `expectedRevision`.
 *
 * `anonymous` is permanent. Every later request for something else answers
 * `conflict` with `anonymized`, whatever revision it names and even after the
 * record had an account in between.
 *
 * It runs no follow-up. When the result is `applied` on content that is already
 * public, call `contentHistoricalAttributionEffects()` after the transaction
 * commits, or cached pages keep showing the old name for a while.
 *
 * @param tx The transaction the content is written in. It locks the record, so
 * a plain database handle would release the lock too early.
 * @throws {ContentProvenanceError} When the request itself is wrong; branch on
 * `code`. Thrown before anything is written, so the transaction stays usable.
 *
 * @example
 * ```ts
 * await c.get("db").transaction(async tx => {
 *   const comment = await commentContent
 *     .editorialService(c, { pluginId: "@acme/forum" })
 *     .create(values, { actor: CONTENT_SYSTEM_ACTOR, tx });
 *
 *   const result = await setContentHistoricalAttribution(
 *     c,
 *     tx,
 *     { contentTypeId: "forum.comment", field: "author", itemId: comment.row.id },
 *     { name: "Kasia", type: "guest" },
 *   );
 *   if (result.status === "conflict") report(result.reason, result.current);
 * });
 * ```
 */
export const setContentHistoricalAttribution = async (
  c: Context,
  tx: ContentDatabase,
  target: ContentAttributionTarget,
  attribution: ContentHistoricalAttribution | null,
  { expectedRevision }: ContentProvenanceWriteOptions = {},
): Promise<ContentAttributionResult> => {
  const resolved = resolveTarget(c, target);
  const { definition, itemId, model, refuse } = resolved;
  const table = model.provenanceTables.attributions;
  if (
    !table ||
    !definition.provenance.attributions?.fields.includes(target.field)
  ) {
    return refuse(
      CONTENT_PROVENANCE_CODES.fieldUnsupported,
      `"${target.field}" is not a user field with \`historicalAttribution: true\`.`,
    );
  }
  const wanted = parseAttribution(attribution, refuse);

  const author = await lockRecord(
    tx,
    resolved,
    (model.columns as Record<string, PgColumn>)[target.field],
  );
  const where = and(eq(table.itemId, itemId), eq(table.field, target.field));
  const [row] = await tx
    .select({
      anonymizedAt: table.anonymizedAt,
      name: table.name,
      revision: table.revision,
      state: table.state,
    })
    .from(table)
    .where(where)
    .limit(1);
  const current = row ? storedAttribution(row) : null;

  if (wanted !== null && author !== null) {
    return { current, reason: "author_linked", status: "conflict" };
  }
  if (isSameAttribution(current?.attribution ?? null, wanted)) {
    return { current, status: "unchanged" };
  }
  const anonymizedAt = row?.anonymizedAt ?? null;
  if (anonymizedAt !== null && wanted?.type !== "anonymous") {
    return { current, reason: "anonymized", status: "conflict" };
  }

  const onlyRemovesName =
    current?.attribution?.type === "guest" && wanted?.type === "anonymous";
  const allowed =
    expectedRevision === undefined
      ? current === null || wanted === null || onlyRemovesName
      : current?.revision === expectedRevision;
  if (!allowed) {
    return { current, reason: "state_changed", status: "conflict" };
  }

  const revision = (current?.revision ?? 0) + 1;
  const values = {
    anonymizedAt:
      wanted?.type === "anonymous" ? (anonymizedAt ?? new Date()) : null,
    name: wanted?.type === "guest" ? wanted.name : null,
    revision,
    state: wanted?.type ?? ("withdrawn" as const),
  };
  await (current
    ? tx.update(table).set(values).where(where)
    : tx.insert(table).values({ ...values, field: target.field, itemId }));

  return { current: { attribution: wanted, revision }, status: "applied" };
};

/** Why a file can't be confirmed for any record, whatever its document says. */
export type ContentAttachmentRefusalCode = Extract<
  ContentProvenanceCode,
  | typeof CONTENT_PROVENANCE_CODES.fileMissing
  | typeof CONTENT_PROVENANCE_CODES.fileNotPrivate
  | typeof CONTENT_PROVENANCE_CODES.privateStorageUnavailable
>;

/** The stored file a confirmation needs, held until the transaction ends. */
const lockPrivateFile = async (
  c: Context,
  tx: ContentDatabase,
  fileId: number,
): Promise<
  | { code: ContentAttachmentRefusalCode; message: string }
  | { file: { mimeType: null | string; name: string; size: number } }
> => {
  if (!contentAccessAttachmentSupport(c).privateStorage) {
    return {
      code: CONTENT_PROVENANCE_CODES.privateStorageUnavailable,
      message:
        "The storage adapter has no private store, so this file can't be served through an access check.",
    };
  }
  const missing = {
    code: CONTENT_PROVENANCE_CODES.fileMissing,
    message: `File ${fileId} does not exist.`,
  };
  // Postgres would refuse it too, but that aborts the caller's transaction.
  if (parseContentId("serial", fileId) !== fileId) return missing;
  // Held until commit, so the file can't be deleted between here and there.
  const [row] = await tx
    .select({
      mimeType: core_files.mimeType,
      name: core_files.name,
      size: core_files.size,
      visibility: core_files.visibility,
    })
    .from(core_files)
    .where(eq(core_files.id, fileId))
    .limit(1)
    .for("key share");
  if (!row) return missing;
  if (row.visibility !== "private") {
    return {
      code: CONTENT_PROVENANCE_CODES.fileNotPrivate,
      message: `File ${fileId} is public. Make it private first.`,
    };
  }

  return { file: { mimeType: row.mimeType, name: row.name, size: row.size } };
};

/** An `attachment` node whose attributes come from the stored file. */
export interface ContentAttachmentNode extends RichTextNode {
  attrs: {
    /** The `core_files` id. A file descriptor calls the same number `id`. */
    fileId: number;
    /** The stored MIME type. */
    mimeType: null | string;
    /** The stored display name. */
    name: string;
    /** Bytes. */
    size: number;
    /** Always `null`: a public read fills in the record's download route. */
    src: null;
  };
  type: "attachment";
}

export type ContentAttachmentNodeResult =
  | { code: ContentAttachmentRefusalCode; status: "refused" }
  | { node: ContentAttachmentNode; status: "ready" };

/**
 * Builds the rich-text node for a private file somebody else uploaded, to put
 * in a document before {@link bindContentAttachment} confirms it. Name, MIME
 * type and size are read from `core_files` in the caller's transaction, never
 * taken from the source of an import. Server-only.
 *
 * It refuses the files `bindContentAttachment` would refuse for any record, so
 * leave the node out and report the `code`: no document then names a file that
 * can't be confirmed. The file can't be deleted before the transaction ends.
 *
 * The node has no address. Public reads give a reader who may open the file the
 * record's own download route, and that route answers 404 until the file is
 * confirmed. Let an error or a conflict from `bindContentAttachment` roll the
 * document back with it.
 *
 * It doesn't check who may use the file or that the stored object can be read.
 * Those are the caller's to verify.
 *
 * @param tx The transaction the content is written in.
 *
 * @example
 * ```ts
 * const attachment = await resolveContentAttachmentNode(c, tx, fileId);
 * if (attachment.status === "refused") report(attachment.code);
 * const body = {
 *   content: [
 *     paragraph,
 *     ...(attachment.status === "ready" ? [attachment.node] : []),
 *   ],
 *   type: "doc" as const,
 * };
 * ```
 */
export const resolveContentAttachmentNode = async (
  c: Context,
  tx: ContentDatabase,
  fileId: number,
): Promise<ContentAttachmentNodeResult> => {
  const found = await lockPrivateFile(c, tx, fileId);
  if (!("file" in found)) return { code: found.code, status: "refused" };

  return {
    node: { attrs: { ...found.file, fileId, src: null }, type: "attachment" },
    status: "ready",
  };
};

/** The document a binding is about, locked, and the language it is stored under. */
const lockAttachmentScope = async (
  c: Context,
  tx: ContentDatabase,
  target: ContentAttachmentTarget,
  fileId: number,
) => {
  const resolved = resolveTarget(c, target);
  const { definition, itemId, model, refuse } = resolved;
  // Postgres would refuse it too, but that aborts the caller's transaction.
  if (parseContentId("serial", fileId) !== fileId) {
    return refuse(
      CONTENT_PROVENANCE_CODES.fileMissing,
      "Expected a file identifier.",
    );
  }
  const table = model.provenanceTables.fileBindings;
  if (
    !table ||
    !definition.provenance.fileBindings?.fields.includes(target.field)
  ) {
    return refuse(
      CONTENT_PROVENANCE_CODES.fieldUnsupported,
      `"${target.field}" is not a rich-text field with \`attachmentBindings: true\`.`,
    );
  }

  const localized =
    (definition.fields[target.field] as { localized?: boolean }).localized ===
    true;
  if (localized !== (target.locale !== undefined)) {
    return refuse(
      CONTENT_PROVENANCE_CODES.localeInvalid,
      localized
        ? `"${target.field}" is localized, so the target needs a \`locale\`.`
        : `"${target.field}" is the same in every language, so the target takes no \`locale\`.`,
    );
  }

  // The record before its translation: the order a save of both locks them in.
  if (target.locale === undefined) {
    const columns = model.columns as Record<string, PgColumn>;

    return {
      document: await lockRecord(tx, resolved, columns[target.field]),
      languageId: null,
      refuse,
      resolved,
      table,
    };
  }

  const language = await resolveContentLanguage(c, {
    contentTypeId: definition.id,
    locale: target.locale,
    tx,
  });
  await lockRecord(tx, resolved);
  const columns = model.translationColumns as Record<string, PgColumn>;
  const translations = model.translationTable as PgTable;
  const [translation] = await tx
    .select({ document: columns[target.field] })
    .from(translations)
    .where(and(eq(columns.itemId, itemId), eq(columns.languageId, language.id)))
    .limit(1)
    .for("update");
  if (!translation) {
    return refuse(
      CONTENT_PROVENANCE_CODES.translationMissing,
      `This record has no "${language.locale}" translation.`,
    );
  }

  return {
    document: translation.document,
    languageId: language.id,
    refuse,
    resolved,
    table,
  };
};

const readBinding = async (
  tx: ContentDatabase,
  {
    languageId,
    resolved,
    table,
  }: Awaited<ReturnType<typeof lockAttachmentScope>>,
  { field }: ContentAttachmentTarget,
  fileId: number,
) => {
  const where = and(
    eq(table.itemId, resolved.itemId),
    eq(table.field, field),
    languageId === null
      ? isNull(table.languageId)
      : eq(table.languageId, languageId),
    eq(table.fileId, fileId),
  );
  const [row] = await tx
    .select({ revision: table.revision, revokedAt: table.revokedAt })
    .from(table)
    .where(where)
    .limit(1);

  return { current: row ?? null, where };
};

/**
 * Confirms that a private file belongs to one field of one saved record,
 * although its uploader is somebody else or no longer has an account. For
 * server code that has checked where the file comes from, inside the
 * transaction that writes the content. Server-only.
 *
 * The file has to be named by an attachment, audio, image or video node of that
 * field's stored document, in that language, and be stored privately. It
 * confirms this one place only: another record, field or language that names
 * the same file needs its own call. The file keeps its uploader.
 *
 * From then on the record's download route serves the file to whoever may open
 * the record and, unless it is an image, download its attachments. Only fields
 * in `publicApi.fields` count. The confirmation ends by itself when a saved
 * edit takes the file out of the field, and putting it back doesn't renew it.
 *
 * Repeating a call is safe and answers `unchanged`. After a confirmation was
 * withdrawn the same call answers `conflict`, so a replayed import can't bring
 * it back; pass `expectedRevision` once somebody has decided to.
 *
 * It does not check that the stored object can be read. Verify that in the
 * importer, where a missing file can go to its report.
 *
 * @param tx The transaction the content is written in.
 * @throws {ContentProvenanceError} When the record, translation or file is
 * missing, the file isn't private or isn't in the document, or the storage
 * adapter has no private store; branch on `code`. Thrown before anything is
 * written, so the transaction stays usable.
 * @throws {ContentLanguageError} When `locale` is not an installed language.
 *
 * @example
 * ```ts
 * await bindContentAttachment(
 *   c,
 *   tx,
 *   { contentTypeId: "forum.topic", field: "body", itemId: topicId },
 *   fileId,
 * );
 * ```
 */
export const bindContentAttachment = async (
  c: Context,
  tx: ContentDatabase,
  target: ContentAttachmentTarget,
  fileId: number,
  { expectedRevision }: ContentProvenanceWriteOptions = {},
): Promise<ContentAttachmentBindingResult> => {
  const scope = await lockAttachmentScope(c, tx, target, fileId);
  const { document, languageId, refuse, resolved, table } = scope;
  const { current, where } = await readBinding(tx, scope, target, fileId);

  // Before the file is looked at: a replay after a withdrawal is a conflict,
  // whether or not the document still names the file.
  const inForce = current?.revokedAt === null;
  const allowed =
    expectedRevision === undefined
      ? current === null || inForce
      : inForce || current?.revision === expectedRevision;
  if (!allowed) {
    return { current, reason: "state_changed", status: "conflict" };
  }

  const found = await lockPrivateFile(c, tx, fileId);
  if (!("file" in found)) return refuse(found.code, found.message);
  if (!richTextUploadFileIdsOf(document).has(fileId)) {
    return refuse(
      CONTENT_PROVENANCE_CODES.fileNotReferenced,
      `No attachment, audio, image or video in "${target.field}" names file ${fileId}.`,
    );
  }

  if (inForce) return { current, status: "unchanged" };

  const revision = (current?.revision ?? 0) + 1;
  await (current
    ? tx.update(table).set({ revision, revokedAt: null }).where(where)
    : tx.insert(table).values({
        field: target.field,
        fileId,
        itemId: resolved.itemId,
        languageId,
        revision,
      }));

  return { current: { revision, revokedAt: null }, status: "applied" };
};

/**
 * Withdraws one confirmation made by {@link bindContentAttachment}. Other
 * records, fields and languages keep theirs, and a reader who may open the file
 * for another reason still can. Server-only.
 *
 * The withdrawal is remembered, so replaying the original
 * `bindContentAttachment` call answers `conflict`. Withdrawing twice, or
 * something that was never confirmed, answers `unchanged`. It never answers
 * `conflict`.
 *
 * @param tx The transaction to run in.
 * @throws {ContentProvenanceError} When the record or translation is missing,
 * or the field doesn't support bindings; branch on `code`.
 * @throws {ContentLanguageError} When `locale` is not an installed language.
 */
export const unbindContentAttachment = async (
  c: Context,
  tx: ContentDatabase,
  target: ContentAttachmentTarget,
  fileId: number,
): Promise<ContentAttachmentBindingResult> => {
  const scope = await lockAttachmentScope(c, tx, target, fileId);
  const { current, where } = await readBinding(tx, scope, target, fileId);
  if (!current || current.revokedAt !== null) {
    return { current, status: "unchanged" };
  }

  const next = { revision: current.revision + 1, revokedAt: new Date() };
  await tx.update(scope.table).set(next).where(where);

  return { current: next, status: "applied" };
};
