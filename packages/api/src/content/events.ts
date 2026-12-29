import type { ContentIdOf } from "./ids";
import type {
  ContentFieldName,
  ContentFieldsOf,
  ContentLocalizedFieldName,
} from "./types";

/**
 * The last segment of a content event name, `content.{contentTypeId}.{action}`.
 * Which actions a content type emits depends on the options it enables - see
 * {@link ContentEventsFor}. Listen with `contentEvent(definition, action)`.
 */
export type ContentEventAction =
  | "attribution_changed"
  | "closed"
  | "created"
  | "deleted"
  | "delivery_redirect_created"
  | "delivery_slug_changed"
  | "duplicated"
  | "hidden"
  | "moved"
  | "published"
  | "reopened"
  | "restored"
  | "schedule_cancelled"
  | "scheduled"
  | "translation_created"
  | "translation_deleted"
  | "translation_published"
  | "translation_restored"
  | "translation_unpublished"
  | "translation_updated"
  | "trashed"
  | "unhidden"
  | "unpublished"
  | "untrashed"
  | "updated";

/**
 * Payload of `content.{id}.attribution_changed` (needs a user field with
 * `historicalAttribution`). It names no person: read the record again for what
 * is public now.
 */
export interface ContentAttributionChangedPayload<
  TId = number,
  TField extends string = string,
> {
  contentId: TId;
  /** The user field whose attribution was set, changed or removed. */
  field: TField;
}

/** Payload of `content.{id}.created`. */
export interface ContentCreatedPayload<TId = number> {
  contentId: TId;
}

/** Payload of `content.{id}.created` on a content type with `duplication`. */
export interface ContentDuplicableCreatedPayload<TId = number> {
  contentId: TId;
  /** The source record, when the new record is a duplicate. */
  duplicatedFromId?: TId;
}

/** Payload of `content.{id}.duplicated`. */
export interface ContentDuplicatedPayload<TId = number> {
  actorUserId: null | number;
  /** The new copy. */
  contentId: TId;
  contentTypeId: string;
  /** The record that was copied. */
  sourceId: TId;
}

/** Payload of `content.{id}.hidden` (needs `visibility`). */
export interface ContentHiddenPayload<TId = number> {
  actorUserId: null | number;
  contentId: TId;
  hiddenAt: Date;
}

/** Payload of `content.{id}.unhidden` (needs `visibility`). */
export interface ContentUnhiddenPayload<TId = number> {
  actorUserId: null | number;
  contentId: TId;
}

/**
 * Payload of `content.{id}.trashed` (needs `trash`): the record moved to the
 * Recycle Bin. Reversible - listeners drop public projections, never data. A
 * purge emits `deleted`.
 */
export interface ContentTrashedPayload<TId = number> {
  actorUserId: null | number;
  contentId: TId;
  /** When the retention worker may purge it. */
  expiresAt: Date;
  /** Matches the record's `trashOperationId` while it stays trashed. */
  operationId: string;
  trashedAt: Date;
}

/**
 * Payload of `content.{id}.untrashed` (needs `trash`): the record came back
 * from the Recycle Bin with the state it had before. Not a new publication:
 * nothing that announces new content should react to it.
 */
export interface ContentUntrashedPayload<TId = number> {
  actorUserId: null | number;
  contentId: TId;
  /** The trash operation this restore undid. */
  operationId: string;
}

/** Payload of `content.{id}.closed` (needs `close`). */
export interface ContentClosedPayload<TId = number> {
  actorUserId: null | number;
  closedAt: Date;
  contentId: TId;
}

/** Payload of `content.{id}.reopened` (needs `close`). */
export interface ContentReopenedPayload<TId = number> {
  actorUserId: null | number;
  contentId: TId;
}

/**
 * Payload of `content.{id}.moved` (needs `move`): the record was filed under
 * another container or category. Emitted after the `updated` the same write
 * emits, so a listener of `updated` keeps seeing every change.
 */
export interface ContentMovedPayload<TId = number> {
  actorUserId: null | number;
  contentId: TId;
  /** The `move.field` that was rewritten. */
  field: string;
  /** Where it was filed before: one id, or several for a multiple relation. */
  from: (number | string)[];
  /** The container or related record it is filed under now. */
  to: number | string;
}

/** Payload of `content.{id}.deleted`. */
export interface ContentDeletedPayload<TId = number> {
  contentId: TId;
}

/** Payload of `content.{id}.updated`, a change to the record's shared fields. */
export interface ContentUpdatedPayload<TDefinition> {
  /** Shared fields whose value changed. Translation changes have their own events. */
  changedFields: ContentFieldName<TDefinition>[];
  contentId: ContentIdOf<TDefinition>;
}

/** Payload of `content.{id}.published` (needs `publication`). */
export interface ContentPublishedPayload<TId = number> {
  contentId: TId;
  /** When the row was published for the *first* time; never rewritten. */
  publishedAt: Date;

  /** Who booked the schedule, when a schedule fired it. */
  scheduledBy?: null | number;

  /** The schedule that fired it, and the idempotency key for retries. */
  scheduleId?: number;
}

/** Payload of `content.{id}.unpublished` (needs `publication`). */
export interface ContentUnpublishedPayload<TId = number> {
  contentId: TId;
  /** As on `published`: who scheduled it, when a schedule fired it. */
  scheduledBy?: null | number;
  /** As on `published`: the booking, and the idempotency key for retries. */
  scheduleId?: number;
}

/** Payload of `content.{id}.restored` - a revision restored (needs `editorial`). */
export interface ContentRestoredPayload<TDefinition> {
  changedFields: ContentFieldName<TDefinition>[];
  contentId: ContentIdOf<TDefinition>;
  /** The revision the values came from. */
  restoredFromRevisionId: number;
  /** The revision this restore itself created. */
  revisionId: number;
  version: number;
}

/** Payload of `content.{id}.scheduled` (needs `editorial.scheduling`). */
export interface ContentScheduledPayload<TId = number> {
  action: "publish" | "unpublish";
  /** The staff member who booked it. */
  actorUserId: null | number;
  contentId: TId;
  scheduledFor: Date;
  scheduleId: number;
}

/** Payload of `content.{id}.schedule_cancelled` (needs `editorial.scheduling`). */
export interface ContentScheduleCancelledPayload<TId = number> {
  action: "publish" | "unpublish";
  actorUserId: null | number;
  contentId: TId;
  scheduleId: number;
}

type ContentPublicationEventsFor<TDefinition extends { id: string }> =
  TDefinition extends { publication: { enabled: true } }
    ? Record<
        `content.${TDefinition["id"]}.published`,
        ContentPublishedPayload<ContentIdOf<TDefinition>>
      > &
        Record<
          `content.${TDefinition["id"]}.unpublished`,
          ContentUnpublishedPayload<ContentIdOf<TDefinition>>
        >
    : Record<never, never>;

/**
 * The extra event the editorial workflow adds, gated on `editorial`, so a
 * listener for it cannot be registered without it.
 */
type ContentEditorialEventsFor<TDefinition extends { id: string }> =
  (TDefinition extends { editorial: { enabled: true } }
    ? Record<
        `content.${TDefinition["id"]}.restored`,
        ContentRestoredPayload<TDefinition>
      >
    : Record<never, never>) &
    (TDefinition extends { editorial: { scheduling: { enabled: true } } }
      ? Record<
          `content.${TDefinition["id"]}.schedule_cancelled`,
          ContentScheduleCancelledPayload<ContentIdOf<TDefinition>>
        > &
          Record<
            `content.${TDefinition["id"]}.scheduled`,
            ContentScheduledPayload<ContentIdOf<TDefinition>>
          >
      : Record<never, never>);

/**
 * What every translation event carries. `languageId` rides along for anything
 * joining against `core_languages` directly.
 *
 * Deliberately not folded into `updated`: a shared update invalidates every
 * locale, a translation update only one.
 */
export interface ContentTranslationEventPayload<TId = number> {
  contentId: TId;
  languageId: number;
  /** The canonical `core_languages.code`. */
  locale: string;
  /** The version *this translation* holds after the mutation. */
  version: number;
}

export interface ContentTranslationCreatedPayload<
  TId = number,
> extends ContentTranslationEventPayload<TId> {
  /**
   * The revision this mutation wrote. Absent for a localized content type
   * without `editorial`, which keeps no history.
   */
  revisionId?: number;
}

export interface ContentTranslationUpdatedPayload<
  TDefinition,
> extends ContentTranslationEventPayload<ContentIdOf<TDefinition>> {
  /** Localized field names this write moved. Never a shared field. */
  changedFields: ContentLocalizedFieldName<TDefinition>[];
  revisionId?: number;
}

export interface ContentTranslationDeletedPayload<
  TId = number,
> extends ContentTranslationEventPayload<TId> {
  revisionId?: number;
}

export interface ContentTranslationPublishedPayload<
  TId = number,
> extends ContentTranslationEventPayload<TId> {
  /** When this language was first published; never rewritten. */
  publishedAt: Date | null;
  revisionId?: number;
}

export interface ContentTranslationUnpublishedPayload<
  TId = number,
> extends ContentTranslationEventPayload<TId> {
  revisionId?: number;
}

export interface ContentTranslationRestoredPayload<
  TDefinition,
> extends ContentTranslationEventPayload<ContentIdOf<TDefinition>> {
  changedFields: ContentLocalizedFieldName<TDefinition>[];
  /** The revision the values came from - always one of this locale's own. */
  restoredFromRevisionId: number;
  /** The revision this restore itself created. */
  revisionId: number;
}

/**
 * The six events a localized content type adds, gated on `localization`, so a
 * listener for one cannot be registered without it. The three lifecycle events
 * also need publication: without it there is no translation status to move.
 */
type ContentLocalizationEventsFor<TDefinition extends { id: string }> =
  (TDefinition extends {
    editorial: { enabled: true };
    localization: { enabled: true };
  }
    ? Record<
        `content.${TDefinition["id"]}.translation_restored`,
        ContentTranslationRestoredPayload<TDefinition>
      >
    : Record<never, never>) &
    (TDefinition extends {
      localization: { enabled: true };
      publication: { enabled: true };
    }
      ? Record<
          `content.${TDefinition["id"]}.translation_published`,
          ContentTranslationPublishedPayload<ContentIdOf<TDefinition>>
        > &
          Record<
            `content.${TDefinition["id"]}.translation_unpublished`,
            ContentTranslationUnpublishedPayload<ContentIdOf<TDefinition>>
          >
      : Record<never, never>) &
    (TDefinition extends { localization: { enabled: true } }
      ? Record<
          `content.${TDefinition["id"]}.translation_created`,
          ContentTranslationCreatedPayload<ContentIdOf<TDefinition>>
        > &
          Record<
            `content.${TDefinition["id"]}.translation_deleted`,
            ContentTranslationDeletedPayload<ContentIdOf<TDefinition>>
          > &
          Record<
            `content.${TDefinition["id"]}.translation_updated`,
            ContentTranslationUpdatedPayload<TDefinition>
          >
      : Record<never, never>);

/**
 * A record's canonical public URL moved. Emitted in addition to the `updated`
 * (or `restored`) event: a listener that warms a CDN or writes an edge redirect
 * table cannot find the slug field in `changedFields` by name.
 *
 * `locale` is `null` when the slug is shared.
 */
export interface ContentDeliverySlugChangedPayload<TId = number> {
  /** The path the record answers to now. */
  canonicalPath: string;
  contentId: TId;
  locale: null | string;
  /** The path it answered to before, or `null` when it had no public URL yet. */
  previousPath: null | string;
  previousSlug: null | string;
  slug: string;
}

/**
 * A historical public URL became a redirect. Emitted only when the old slug had
 * been publicly addressable, so correcting a draft's slug emits nothing.
 */
export interface ContentDeliveryRedirectCreatedPayload<TId = number> {
  /** Where the historical path now redirects to. */
  canonicalPath: string;
  contentId: TId;
  locale: null | string;
  /** The retired path, which now answers with a permanent redirect. */
  previousPath: string;
  previousSlug: string;
}

/**
 * The two events the delivery layer adds, gated on `delivery: true`, so a
 * listener for one cannot be registered without it. The redirect event is not
 * gated on `redirects` as well, because that is a resolved boolean rather than
 * a literal on the definition's type.
 */
type ContentDeliveryEventsFor<TDefinition extends { id: string }> =
  TDefinition extends { delivery: { enabled: true } }
    ? Record<
        `content.${TDefinition["id"]}.delivery_redirect_created`,
        ContentDeliveryRedirectCreatedPayload<ContentIdOf<TDefinition>>
      > &
        Record<
          `content.${TDefinition["id"]}.delivery_slug_changed`,
          ContentDeliverySlugChangedPayload<ContentIdOf<TDefinition>>
        >
    : Record<never, never>;

type ContentDuplicationEventsFor<TDefinition extends { id: string }> =
  TDefinition extends { duplication: { enabled: true } }
    ? Record<
        `content.${TDefinition["id"]}.duplicated`,
        ContentDuplicatedPayload<ContentIdOf<TDefinition>>
      >
    : Record<never, never>;

type ContentVisibilityEventsFor<TDefinition extends { id: string }> =
  TDefinition extends { visibility: { enabled: true } }
    ? Record<
        `content.${TDefinition["id"]}.hidden`,
        ContentHiddenPayload<ContentIdOf<TDefinition>>
      > &
        Record<
          `content.${TDefinition["id"]}.unhidden`,
          ContentUnhiddenPayload<ContentIdOf<TDefinition>>
        >
    : Record<never, never>;

type ContentAttributionFieldName<TDefinition> = string &
  {
    [
      K in keyof ContentFieldsOf<TDefinition>
    ]: ContentFieldsOf<TDefinition>[K] extends {
      historicalAttribution: true;
    }
      ? K
      : never;
  }[keyof ContentFieldsOf<TDefinition>];

type ContentAttributionEventsFor<TDefinition extends { id: string }> = [
  ContentAttributionFieldName<TDefinition>,
] extends [never]
  ? Record<never, never>
  : Record<
      `content.${TDefinition["id"]}.attribution_changed`,
      ContentAttributionChangedPayload<
        ContentIdOf<TDefinition>,
        ContentAttributionFieldName<TDefinition>
      >
    >;

// `trash.enabled` is a plain boolean on a resolved definition, so the pair is
// typed for every content type; only those with `trash` emit it.
type ContentTrashEventsFor<TDefinition extends { id: string }> = Record<
  `content.${TDefinition["id"]}.trashed`,
  ContentTrashedPayload<ContentIdOf<TDefinition>>
> &
  Record<
    `content.${TDefinition["id"]}.untrashed`,
    ContentUntrashedPayload<ContentIdOf<TDefinition>>
  >;

type ContentCloseEventsFor<TDefinition extends { id: string }> =
  TDefinition extends { close: { enabled: true } }
    ? Record<
        `content.${TDefinition["id"]}.closed`,
        ContentClosedPayload<ContentIdOf<TDefinition>>
      > &
        Record<
          `content.${TDefinition["id"]}.reopened`,
          ContentReopenedPayload<ContentIdOf<TDefinition>>
        >
    : Record<never, never>;

type ContentMoveEventsFor<TDefinition extends { id: string }> =
  TDefinition extends { move: { enabled: true } }
    ? Record<
        `content.${TDefinition["id"]}.moved`,
        ContentMovedPayload<ContentIdOf<TDefinition>>
      >
    : Record<never, never>;

/**
 * The events a content type emits, as a literal-keyed map from event name to
 * the payload listeners receive. `contentEvent(definition, action)` types its
 * definitions from it, so `changedFields` narrows to the content type's own
 * field names. The envelope already carries the actor, plugin and timestamp,
 * so the payloads stay minimal.
 */
export type ContentEventsFor<TDefinition extends { id: string }> =
  ContentAttributionEventsFor<TDefinition> &
    ContentCloseEventsFor<TDefinition> &
    ContentDeliveryEventsFor<TDefinition> &
    ContentDuplicationEventsFor<TDefinition> &
    ContentEditorialEventsFor<TDefinition> &
    ContentLocalizationEventsFor<TDefinition> &
    ContentMoveEventsFor<TDefinition> &
    ContentPublicationEventsFor<TDefinition> &
    ContentTrashEventsFor<TDefinition> &
    ContentVisibilityEventsFor<TDefinition> &
    Record<
      `content.${TDefinition["id"]}.created`,
      TDefinition extends { duplication: { enabled: true } }
        ? ContentDuplicableCreatedPayload<ContentIdOf<TDefinition>>
        : ContentCreatedPayload<ContentIdOf<TDefinition>>
    > &
    Record<
      `content.${TDefinition["id"]}.deleted`,
      ContentDeletedPayload<ContentIdOf<TDefinition>>
    > &
    Record<
      `content.${TDefinition["id"]}.updated`,
      ContentUpdatedPayload<TDefinition>
    >;
