import type {
  CONTENT_ADVANCED_CODES,
  CONTENT_HISTORICAL_STATE_CODES,
  CONTENT_HISTORICAL_UPDATE_CODES,
  CONTENT_PROVENANCE_CODES,
} from "./const";
import type { ContentId } from "./ids";
import type { ContentScheduleCode } from "./schedules";

import { CONTENT_PUBLIC_WRITE_ISSUE_CODES } from "./const";

/** An issue code the public write routes add next to Zod's own. */
export type ContentPublicWriteIssueCode =
  (typeof CONTENT_PUBLIC_WRITE_ISSUE_CODES)[keyof typeof CONTENT_PUBLIC_WRITE_ISSUE_CODES];

export type ContentAdvancedCode =
  (typeof CONTENT_ADVANCED_CODES)[keyof typeof CONTENT_ADVANCED_CODES];

export class ContentEngineError extends Error {
  constructor(
    message: string,
    options?: { cause?: unknown; contentTypeId?: string },
  ) {
    super(
      options?.contentTypeId
        ? `[Content Engine] ${options.contentTypeId}: ${message}`
        : `[Content Engine] ${message}`,
      { cause: options?.cause },
    );

    this.name = "ContentEngineError";
    this.contentTypeId = options?.contentTypeId;
  }

  readonly contentTypeId: string | undefined;
}

/**
 * A payload the engine understood but cannot write, such as a slug that
 * normalises to nothing.
 *
 * Per-request, with a message meant for the client: the generated routes answer
 * 400, where every other `ContentEngineError` is a configuration bug and a 500.
 */
export class ContentInputError extends ContentEngineError {
  constructor(
    message: string,
    options?: { cause?: unknown; contentTypeId?: string },
  ) {
    super(message, options);

    this.name = "ContentInputError";
  }
}

/**
 * A write lost the race: the record moved between the read the editor started
 * from and the write they sent.
 *
 * Carries both versions, so the AdminCP can reload the newer row and show what
 * changed. The generated routes turn it into a structured 409.
 */
export class ContentVersionConflict extends ContentEngineError {
  constructor({
    contentTypeId,
    currentVersion,
    expectedVersion,
    itemId,
  }: {
    contentTypeId: string;
    currentVersion: number;
    expectedVersion: number;
    itemId: ContentId;
  }) {
    super(
      `This record is at version ${currentVersion}, not ${expectedVersion}. Someone else saved it first.`,
      { contentTypeId },
    );

    this.name = "ContentVersionConflict";
    this.currentVersion = currentVersion;
    this.expectedVersion = expectedVersion;
    this.itemId = itemId;
  }

  readonly currentVersion: number;
  readonly expectedVersion: number;
  readonly itemId: ContentId;
}

/**
 * A write to a record that is in the Recycle Bin. Editing, publishing, hiding
 * and every other change is paused until the record is restored; only a purge
 * may remove it. Mapped to a `409` with `code: "CONTENT_TRASHED"`.
 */
export class ContentTrashedError extends ContentEngineError {
  constructor({
    contentTypeId,
    itemId,
  }: {
    contentTypeId: string;
    itemId: ContentId;
  }) {
    super("This record is in the Recycle Bin. Restore it before changing it.", {
      contentTypeId,
    });

    this.name = "ContentTrashedError";
    this.itemId = itemId;
  }

  readonly itemId: ContentId;
}

/**
 * Throws {@link ContentTrashedError} when `row` carries a Recycle Bin
 * tombstone. A no-op for types without `trash`.
 */
export const assertContentNotTrashed = (
  row: null | Record<string, unknown> | undefined,
  { contentTypeId, itemId }: { contentTypeId: string; itemId: ContentId },
): void => {
  const trashedAt = row?.trashedAt;
  if (trashedAt !== null && trashedAt !== undefined) {
    throw new ContentTrashedError({ contentTypeId, itemId });
  }
};

/**
 * A revision that cannot be applied to the record as it stands today. Thrown
 * before anything is written. `fields` names the content type's own fields,
 * never a Zod issue tree, which would leak internal paths.
 */
export class ContentRevisionNotRestorable extends ContentEngineError {
  constructor({
    contentTypeId,
    fields,
    revisionId,
  }: {
    contentTypeId: string;
    fields: string[];
    revisionId: number;
  }) {
    super(
      `Revision ${revisionId} cannot be restored: ${fields.join(", ")} ${fields.length === 1 ? "is" : "are"} no longer valid for this content type.`,
      { contentTypeId },
    );

    this.name = "ContentRevisionNotRestorable";
    this.fields = fields;
    this.revisionId = revisionId;
  }

  readonly fields: string[];
  readonly revisionId: number;
}

/**
 * A translation write lost the race against another edit of the same locale.
 * Separate from {@link ContentVersionConflict} because a translation's version
 * belongs to one language and the base row's is shared.
 */
export class ContentTranslationVersionConflict extends ContentEngineError {
  constructor({
    contentTypeId,
    currentVersion,
    expectedVersion,
    itemId,
    locale,
  }: {
    contentTypeId: string;
    currentVersion: number;
    expectedVersion: number;
    itemId: ContentId;
    locale: string;
  }) {
    super(
      `The ${locale} translation is at version ${currentVersion}, not ${expectedVersion}. Someone else saved it first.`,
      { contentTypeId },
    );

    this.name = "ContentTranslationVersionConflict";
    this.currentVersion = currentVersion;
    this.expectedVersion = expectedVersion;
    this.itemId = itemId;
    this.locale = locale;
  }

  readonly currentVersion: number;
  readonly expectedVersion: number;
  readonly itemId: ContentId;
  readonly locale: string;
}

/**
 * An attempt to remove the default-locale translation. It is created in the
 * same transaction as the base row, so a record always resolves in at least one
 * language; deleting it would leave the row addressable and empty in all of
 * them.
 */
export class ContentDefaultTranslationRequired extends ContentEngineError {
  constructor({
    contentTypeId,
    itemId,
    locale,
  }: {
    contentTypeId: string;
    itemId: ContentId;
    locale: string;
  }) {
    super(
      `"${locale}" is the default locale, so its translation cannot be deleted. Delete the record itself, or change the content type's default locale first.`,
      { contentTypeId },
    );

    this.name = "ContentDefaultTranslationRequired";
    this.itemId = itemId;
    this.locale = locale;
  }

  readonly itemId: ContentId;
  readonly locale: string;
}

export class ContentTranslationExists extends ContentEngineError {
  constructor({
    contentTypeId,
    itemId,
    locale,
  }: {
    contentTypeId: string;
    itemId: ContentId;
    locale: string;
  }) {
    super(
      `This record already has a "${locale}" translation. Update it instead of creating a second one.`,
      { contentTypeId },
    );

    this.name = "ContentTranslationExists";
    this.itemId = itemId;
    this.locale = locale;
  }

  readonly itemId: ContentId;
  readonly locale: string;
}

export class ContentLanguageError extends ContentEngineError {
  constructor({
    contentTypeId,
    locale,
    reason,
  }: {
    contentTypeId?: string;
    locale: string;
    reason: "disabled" | "missing";
  }) {
    super(
      reason === "missing"
        ? `Unknown locale "${locale}". Add the language in AdminCP -> Languages first.`
        : `Locale "${locale}" is disabled on this installation, so its content cannot be written.`,
      { contentTypeId },
    );

    this.name = "ContentLanguageError";
    this.locale = locale;
    this.reason = reason;
  }

  readonly locale: string;
  readonly reason: "disabled" | "missing";
}

export class ContentTranslationItemMissing extends ContentEngineError {
  constructor({
    contentTypeId,
    itemId,
  }: {
    contentTypeId: string;
    itemId: ContentId;
  }) {
    super(`No record with id ${itemId} to translate.`, { contentTypeId });

    this.name = "ContentTranslationItemMissing";
    this.itemId = itemId;
  }

  readonly itemId: ContentId;
}

/**
 * A collection write the engine cannot apply: a relation target that does not
 * exist, or a repeatable child that belongs to another record.
 *
 * Per-request, like {@link ContentInputError}, and checked before anything is
 * written. The driver's `23503` cannot say which of a junction row's two
 * references was the bad one. `ids` echoes the caller's own offending
 * identifiers and nothing else.
 */
export class ContentAdvancedInputError extends ContentInputError {
  constructor({
    code,
    contentTypeId,
    field,
    ids,
    message,
  }: {
    code: ContentAdvancedCode;
    contentTypeId: string;
    field: string;
    ids: ContentId[];
    message: string;
  }) {
    super(message, { contentTypeId });

    this.name = "ContentAdvancedInputError";
    this.code = code;
    this.field = field;
    this.ids = ids;
  }

  readonly code: ContentAdvancedCode;
  readonly field: string;
  readonly ids: ContentId[];
}

/**
 * A slug that another record's public URL history already owns.
 *
 * A historical public URL stays reserved for its content type and locale while
 * redirects are enabled: otherwise `/articles/hello` could stop redirecting to
 * its article and start resolving to an unrelated one.
 *
 * Per-request, like {@link ContentInputError}. It echoes only the caller's own
 * input and the content type id, never the owning record's identifier, which
 * would let a public write probe for records it cannot read.
 */
export class ContentDeliverySlugReserved extends ContentEngineError {
  constructor({
    contentTypeId,
    locale,
    slug,
  }: {
    contentTypeId: string;
    locale: null | string;
    slug: string;
  }) {
    super(
      locale === null
        ? `The address "${slug}" is reserved: another record used it publicly and it still redirects there. Pick a different one.`
        : `The address "${slug}" is reserved in "${locale}": another record used it publicly and it still redirects there. Pick a different one.`,
      { contentTypeId },
    );

    this.name = "ContentDeliverySlugReserved";
    this.locale = locale;
    this.slug = slug;
  }

  readonly locale: null | string;
  readonly slug: string;
}

/**
 * A delivery operation on a content type that has no delivery layer. A
 * configuration bug: the model exposes no `deliveryService` for it, so somebody
 * built the service by hand.
 */
export class ContentDeliveryNotEnabled extends ContentEngineError {
  constructor({ contentTypeId }: { contentTypeId: string }) {
    super(
      "This content type has no `delivery` block, so it has no canonical URL, no slug history and no sitemap. Add `delivery: true` to generate them.",
      { contentTypeId },
    );

    this.name = "ContentDeliveryNotEnabled";
  }
}

/**
 * A schedule that does not make sense: a time already past, or an unpublish
 * that would fire before the publish it follows. `code` picks the message and
 * the field in the AdminCP; the same rule also runs client-side.
 */
export class ContentScheduleError extends ContentEngineError {
  constructor(
    message: string,
    {
      code,
      contentTypeId,
    }: { code: ContentScheduleCode; contentTypeId: string },
  ) {
    super(message, { contentTypeId });

    this.name = "ContentScheduleError";
    this.code = code;
  }

  readonly code: ContentScheduleCode;
}

export class ContentDuplicateSlugConflict extends ContentEngineError {
  constructor({
    contentTypeId,
    field,
    locale,
    slug,
  }: {
    contentTypeId: string;
    field: string;
    locale: null | string;
    slug: string;
  }) {
    super(
      locale === null
        ? `Could not find a free "${field}" for the copy (last tried "${slug}"). Send "${field}" explicitly.`
        : `Could not find a free "${field}" in "${locale}" for the copy (last tried "${slug}"). Send "${field}" explicitly.`,
      { contentTypeId },
    );

    this.name = "ContentDuplicateSlugConflict";
    this.field = field;
    this.locale = locale;
    this.slug = slug;
  }

  readonly field: string;
  readonly locale: null | string;
  readonly slug: string;
}

export class ContentDuplicateUniqueRequired extends ContentEngineError {
  constructor({
    contentTypeId,
    fields,
  }: {
    contentTypeId: string;
    fields: string[];
  }) {
    super(
      `A copy needs a new value for ${fields.map(name => `"${name}"`).join(", ")}: ${fields.length === 1 ? "it is" : "they are"} unique, and the source already holds the current one.`,
      { contentTypeId },
    );

    this.name = "ContentDuplicateUniqueRequired";
    this.fields = fields;
  }

  readonly fields: string[];
}

export type ContentProvenanceCode =
  (typeof CONTENT_PROVENANCE_CODES)[keyof typeof CONTENT_PROVENANCE_CODES];

/**
 * A provenance write that cannot apply as sent: an unknown record, a field
 * that did not opt in, a file that is missing, public or not in the document.
 *
 * For the server code that made the call, which branches on `code`. The
 * message never repeats a rejected name, so it is safe to log. A record whose
 * stored state differs from the request is not an error: the functions return
 * `status: "conflict"` for it.
 */
export class ContentProvenanceError extends ContentEngineError {
  constructor(
    message: string,
    {
      code,
      contentTypeId,
      field,
      itemId,
    }: {
      code: ContentProvenanceCode;
      contentTypeId: string;
      field: string;
      itemId: ContentId;
    },
  ) {
    super(message, { contentTypeId });

    this.name = "ContentProvenanceError";
    this.code = code;
    this.field = field;
    this.itemId = itemId;
  }

  readonly code: ContentProvenanceCode;
  readonly field: string;
  readonly itemId: ContentId;
}

export type ContentHistoricalStateCode =
  (typeof CONTENT_HISTORICAL_STATE_CODES)[keyof typeof CONTENT_HISTORICAL_STATE_CODES];

/**
 * The dates or the moderation state given to `createHistorical` can't be
 * stored. Thrown before anything is written, so the caller's transaction stays
 * usable.
 *
 * - `stateInvalid`: not a `Date`, an invalid one, or an unknown key.
 * - `dateInFuture`: a date after the current time.
 * - `stateConflict`: dates that contradict each other, such as an edit before
 *   the record was written.
 * - `unsupported`: the content type or the service has no such state.
 * - `userMissing`: `hidden.by` or `closed.by` names nobody.
 */
export class ContentHistoricalStateError extends ContentEngineError {
  constructor(
    message: string,
    {
      code,
      contentTypeId,
      field,
    }: {
      code: ContentHistoricalStateCode;
      contentTypeId: string;
      field: null | string;
    },
  ) {
    super(message, { contentTypeId });

    this.name = "ContentHistoricalStateError";
    this.code = code;
    this.field = field;
  }

  readonly code: ContentHistoricalStateCode;
  /** The refused key, such as `hidden.at`, or `null` when it isn't about one. */
  readonly field: null | string;
}

export type ContentHistoricalUpdateCode =
  (typeof CONTENT_HISTORICAL_UPDATE_CODES)[keyof typeof CONTENT_HISTORICAL_UPDATE_CODES];

/**
 * `updateHistorical` refused the call itself. Thrown before anything is
 * written, so the caller's transaction stays usable.
 *
 * - `requestContext`: the context belongs to an HTTP request. Only a script
 *   opened with `withServerContext` can correct imported records.
 * - `transactionRequired`: `tx` is the database, not a transaction.
 * - `unsupported`: the content type is localized, or no installed plugin
 *   registers it.
 * - `fieldProtected`: a correction can't set this field.
 * - `fileMissing`: the document newly names a file that doesn't exist.
 * - `fileNotConfirmable`: the document newly names somebody else's private
 *   file, in a field without `attachmentBindings`.
 */
export class ContentHistoricalUpdateError extends ContentEngineError {
  constructor(
    message: string,
    {
      code,
      contentTypeId,
      field,
    }: {
      code: ContentHistoricalUpdateCode;
      contentTypeId: string;
      field: null | string;
    },
  ) {
    super(message, { contentTypeId });

    this.name = "ContentHistoricalUpdateError";
    this.code = code;
    this.field = field;
  }

  readonly code: ContentHistoricalUpdateCode;
  /** The field it is about, or `null`. */
  readonly field: null | string;
}

export type ContentPublicWriteDenial =
  | "forbidden"
  | "notFound"
  | "unauthenticated";

/**
 * A public write refused: `reason` is `unauthenticated`, `forbidden` or
 * `notFound` (also used when `create`/`update` is switched off), and `issue` names a container rule
 * (`edit_window_closed`, `moderators_only`), a closed thread root (`closed`) or
 * a sanction (`posting_restricted`, `approval_required`) when one decided it.
 */
export class ContentPublicWriteDenied extends ContentEngineError {
  constructor({
    contentTypeId,
    issue = null,
    reason,
  }: {
    contentTypeId: string;
    /** Why, when the reason alone would leave the member guessing. */
    issue?:
      | "access_denied"
      | "approval_required"
      | "closed"
      | "edit_window_closed"
      | "moderators_only"
      | "posting_restricted"
      | null;
    reason: ContentPublicWriteDenial;
  }) {
    super(`Public write denied: ${reason}.`, { contentTypeId });

    this.name = "ContentPublicWriteDenied";
    this.issue = issue;
    this.reason = reason;
  }

  readonly issue:
    | "access_denied"
    | "approval_required"
    | "closed"
    | "edit_window_closed"
    | "moderators_only"
    | "posting_restricted"
    | null;
  readonly reason: ContentPublicWriteDenial;
}

export class ContentPublicWriteInputError extends ContentInputError {
  constructor({
    code = CONTENT_PUBLIC_WRITE_ISSUE_CODES.unavailable,
    contentTypeId,
    field,
    message,
  }: {
    /** The issue code the routes answer with. Defaults to `unavailable`. */
    code?: ContentPublicWriteIssueCode;
    contentTypeId: string;
    field: string;
    message: string;
  }) {
    super(message, { contentTypeId });

    this.name = "ContentPublicWriteInputError";
    this.code = code;
    this.field = field;
    this.detail = message;
  }

  readonly code: ContentPublicWriteIssueCode;
  readonly detail: string;
  readonly field: string;
}
