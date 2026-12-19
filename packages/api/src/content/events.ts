import type { ContentIdOf } from "./ids";
import type { ContentFieldName, ContentLocalizedFieldName } from "./types";

/**
 * The last segment of a content event name, `content.{contentTypeId}.{action}`.
 * Which actions a content type emits depends on the options it enables - see
 * {@link ContentEventsFor}. Listen with `contentEvent(definition, action)`.
 */
export type ContentEventAction =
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
 * The extra event the editorial workflow adds.
 *
 * Gated the same way the publication pair is, so a content type without
 * `editorial` gains no key at all and a listener for one cannot be registered.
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
 * What every translation event carries.
 *
 * `locale` first because it is the one field a listener always needs: an event
 * that said only "article 7 changed" would force every consumer to go and ask
 * which language, and half of them would forget. `languageId` rides along for
 * anything joining against `core_languages` directly.
 *
 * Deliberately **not** folded into `updated`. A shared update and a Polish
 * translation update are different domain facts with different consequences - one
 * invalidates every locale, the other invalidates one - and a listener that had to
 * inspect `changedFields` to tell them apart would get it wrong the first time a
 * field was renamed.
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
   * The revision this mutation wrote.
   *
   * Absent for a localized content type without `editorial`, which keeps no
   * history - optional rather than `0`, so a listener that acts on a revision
   * cannot be handed one that does not exist.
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
 * The six events a localized content type adds.
 *
 * Gated on `localization` exactly like the publication and
 * editorial pairs, so a content type without it gains no key at all and a
 * listener for one cannot be registered. That is what keeps every non-localized
 * payload byte-identical to what it was before Stage 5B.
 *
 * The three lifecycle events are gated a second time on publication: without it
 * there is no translation status to move.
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
 * A record's canonical public URL moved.
 *
 * Emitted **in addition to** the `updated` (or `restored`) event, not instead of
 * it: the field mutation and the URL change are two different facts with two
 * different audiences. A listener that mirrors content into another system wants
 * the first; one that warms a CDN, tells an external search engine or writes to an
 * edge redirect table wants the second, and would otherwise have to inspect
 * `changedFields` for a slug field whose name it cannot know.
 *
 * `locale` is `null` when the slug is shared - a content type that is not
 * localized, or a localized one whose slug lives on the base row.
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
 * A historical public URL became a redirect.
 *
 * Emitted only when the old slug had genuinely been *publicly addressable* - so a
 * draft whose slug was corrected three times before it was ever published emits
 * nothing, and a published article that moves emits exactly one. That is the
 * difference between "a URL exists that needs a redirect" and "somebody edited a
 * field", and it is why this is a separate event from the one above rather than a
 * boolean on it.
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
 * The two events the delivery layer adds.
 *
 * Gated on `delivery: true` exactly like the publication, editorial
 * and localization groups, so a content type without it gains no key at all and a
 * listener for one cannot be registered - which is what keeps every Stage 1-7
 * event map byte-identical.
 *
 * Both keys are gated on `delivery` alone rather than the redirect one being gated a
 * second time on `redirects`. Whether a content type keeps slug history is a
 * *resolved* boolean rather than a literal on the definition's type, so a second gate
 * would need another type parameter on `ContentTypeDefinition` to buy one thing: a
 * listener nobody can register for an event that would never have fired anyway.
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
