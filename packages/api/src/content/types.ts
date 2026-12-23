import type { BlockAllowedSpec, ContentNode } from "../blocks/types";
import type { ContentApprovalState } from "./approvals/schema";
import type {
  CONTENT_ADMIN_FORM_MODES,
  CONTENT_DELIVERY_DESCRIPTION_KINDS,
  CONTENT_DELIVERY_NO_INDEX_KINDS,
  CONTENT_DELIVERY_TITLE_KINDS,
  CONTENT_EDITORIAL_FIELDS,
  CONTENT_FILTERABLE_FIELD_KINDS,
  CONTENT_LOCALIZATION_FALLBACKS,
  CONTENT_PUBLIC_EXPOSABLE_COLUMNS,
  CONTENT_PUBLIC_WRITABLE_KINDS,
  CONTENT_PUBLICATION_FIELDS,
  CONTENT_PUBLICATION_STATUSES,
  CONTENT_SEARCH_DESCRIPTION_KINDS,
  CONTENT_SEARCH_TEXT_KINDS,
  CONTENT_SEARCH_TITLE_KINDS,
  CONTENT_SITEMAP_CHANGE_FREQUENCIES,
  CONTENT_SYSTEM_FIELDS,
  CONTENT_TRANSLATION_SYSTEM_FIELDS,
  CONTENT_VISIBILITY_FIELDS,
  CONTENT_VISIBILITY_FILTERS,
} from "./const";
import type { AnyContentContainerDefinition } from "./containers/types";
import type { ResolvedContentTypeAccess } from "./define-access";
import type { ContentFileDescriptor } from "./files";
import type {
  ContentId,
  ContentIdOf,
  ContentIdOfStrategy,
  ContentIdStrategy,
} from "./ids";
import type { ContentPublicAttribution } from "./public-attribution";
import type { ContentPublicPerson } from "./public-person";
import type { RichTextDocument } from "./rich-text/document";
import type { ContentSchemas } from "./schemas";

export type ContentSystemField = (typeof CONTENT_SYSTEM_FIELDS)[number];

export type ContentPublicationField =
  (typeof CONTENT_PUBLICATION_FIELDS)[number];

export type ContentEditorialField = (typeof CONTENT_EDITORIAL_FIELDS)[number];

export type ContentVisibilityField = (typeof CONTENT_VISIBILITY_FIELDS)[number];

export type ContentVisibilityFilter =
  (typeof CONTENT_VISIBILITY_FILTERS)[number];

export type ContentTranslationSystemField =
  (typeof CONTENT_TRANSLATION_SYSTEM_FIELDS)[number];

export type ContentPublicationStatus =
  (typeof CONTENT_PUBLICATION_STATUSES)[number];

/** Postgres `ON DELETE` behaviour of a reference column when its target row is deleted. */
export type ContentOnDelete = "cascade" | "restrict" | "set null";

/** Flattens intersections so editor tooltips show the real shape. */
export type Prettify<T> = { [K in keyof T]: T[K] } & {};

// ---------------------------------------------------------------------------
// Field descriptors
//
// Descriptors are plain, JSON-shaped data: no Drizzle, no React, no Hono. Only
// `relation.target` is a function, and only so two content types can reference
// each other without a circular import. `required` and `nullable` are literal
// type parameters because create-input optionality and value nullability are
// derived from them.
// ---------------------------------------------------------------------------

/** Lets a registered AI action suggest a field's value in the AdminCP form. */
export interface ContentFieldAiAssist {
  /** The AI action's `{pluginId}:{actionId}` key, e.g. `"@vitnode/blog:excerpt.generate"`. */
  action: `${string}:${string}`;
  /** The result is offered to the editor as a suggestion to accept. */
  mode: "suggestion";
  /** Fields of the same record whose current values are sent to the action. */
  sourceFields: readonly string[];
}

export interface ContentFieldShared<
  TRequired extends boolean = boolean,
  TNullable extends boolean = boolean,
> {
  /** Free text or an i18n key surfaced in AdminCP and OpenAPI. */
  description?: string;

  /** Value lives in the translation table, one per language. See `localization`. */
  localized?: boolean;
  /** Column accepts NULL, and `null` is a legal value. */
  nullable: TNullable;
  /** Must be present in the create payload. */
  required: TRequired;
  /** Shows the field in the AdminCP form only while another field has a value. */
  visibleWhen?: ContentFieldVisibleWhen;
}

/**
 * When an AdminCP form shows a field: while the sibling field `field` equals
 * `equals`. A hidden field keeps its stored value; the API still accepts and
 * saves it, so read it together with the field it depends on.
 */
export interface ContentFieldVisibleWhen {
  equals: boolean | null | number | string;
  /** A field of the same record (or container), by name. */
  field: string;
}

export interface ContentTextField<
  TRequired extends boolean = boolean,
  TNullable extends boolean = boolean,
  TDefault extends string | undefined = string | undefined,
  TLocalized extends boolean = boolean,
> extends ContentFieldShared<TRequired, TNullable> {
  ai?: ContentFieldAiAssist;
  // Declared non-optional (but possibly `undefined`) so `HasColumnDefault` can
  // tell "no default" from "defaulted": an optional property would always
  // include `undefined` in its type and the distinction would be lost.
  defaultValue: TDefault;
  kind: "text";
  // Non-optional and literal, for the same reason `required` and `nullable` are:
  // every partition in this file keys off `{ localized: true }`, and an optional
  // `boolean | undefined` would resolve every field to the shared branch.
  localized: TLocalized;
  maxLength?: number;
  minLength?: number;
  /** Adds a unique index on the column. See {@link ContentIndexInput}. */
  unique?: boolean;
}

export type ContentSlugRequired<
  TSource,
  TGenerated extends boolean = false,
> = TGenerated extends true ? false : TSource extends string ? false : true;

export interface ContentSlugField<
  TSource extends string | undefined = string | undefined,
  TLocalized extends boolean = boolean,
  TGenerated extends boolean = boolean,
> extends ContentFieldShared<ContentSlugRequired<TSource, TGenerated>, false> {
  /**
   * The server mints a random URL-safe token on create when no slug is sent -
   * for records with no natural title, such as a forum reply.
   */
  generated: TGenerated;
  /** Prefix the stored slug with the record's id: `42-hello-world`. */
  idPrefix?: boolean;
  kind: "slug";
  localized: TLocalized;
  /** `varchar` length and the truncation point. Defaults to 160. */
  maxLength?: number;
  source: TSource;
}

export interface ContentTextareaField<
  TRequired extends boolean = boolean,
  TNullable extends boolean = boolean,
  TDefault extends string | undefined = string | undefined,
  TLocalized extends boolean = boolean,
> extends ContentFieldShared<TRequired, TNullable> {
  ai?: ContentFieldAiAssist;
  defaultValue: TDefault;
  kind: "textarea";
  localized: TLocalized;
  maxLength?: number;
  minLength?: number;
}

export interface ContentRichTextField<
  TRequired extends boolean = boolean,
  TNullable extends boolean = boolean,
  TLocalized extends boolean = boolean,
> extends ContentFieldShared<TRequired, TNullable> {
  /** Attachments of this field may be confirmed one by one. See `field.richText()`. */
  attachmentBindings?: boolean;
  kind: "richText";
  localized: TLocalized;
  maxBytes?: number;
  /** `@mentions` notify members; `undefined` means on. */
  mentions?: boolean;
  uploads?: boolean | ContentRichTextUploads;
}

/** What a `richText` field's AdminCP editor accepts besides images. */
export interface ContentRichTextUploads {
  /** PDF, Word, PowerPoint and ZIP files as downloadable cards. */
  files?: boolean;
  /** MP4 and WebM videos, played in place. */
  videos?: boolean;
}

export interface ContentNumberField<
  TRequired extends boolean = boolean,
  TNullable extends boolean = boolean,
  TDefault extends number | undefined = number | undefined,
> extends ContentFieldShared<TRequired, TNullable> {
  defaultValue: TDefault;
  /** `true` -> `integer`, `false` -> `double precision`. Always explicit. */
  integer: boolean;
  kind: "number";
  max?: number;
  min?: number;
}

export interface ContentBooleanField<
  TRequired extends boolean = boolean,
  TNullable extends boolean = boolean,
  TDefault extends boolean | undefined = boolean | undefined,
> extends ContentFieldShared<TRequired, TNullable> {
  defaultValue: TDefault;
  kind: "boolean";
}

export interface ContentEnumField<
  TValues extends readonly [string, ...string[]] = readonly [
    string,
    ...string[],
  ],
  TRequired extends boolean = boolean,
  TNullable extends boolean = boolean,
  TDefault extends TValues[number] | undefined = TValues[number] | undefined,
> extends ContentFieldShared<TRequired, TNullable> {
  defaultValue: TDefault;
  /** AdminCP presentation only - storage is always `varchar`. */
  display?: "radio" | "select";
  kind: "enum";
  /** `varchar` length; defaults to 64. */
  length?: number;
  values: TValues;
}

export interface ContentFileField<
  TRequired extends boolean = boolean,
  TNullable extends boolean = boolean,
  TMultiple extends boolean = boolean,
  TOrdered extends boolean = boolean,
> extends ContentFieldShared<TRequired, TNullable> {
  allowedExtensions?: string[];
  /** Accepted media types, lowercased. Omitted, any type is accepted. */
  allowedMimeTypes?: string[];
  kind: "file";

  max?: number;
  /** Largest accepted upload, in bytes. Required, finite, and greater than zero. */
  maxBytes: number;

  min?: number;

  multiple: TMultiple;

  ordered: TOrdered;
}

export interface ContentDateTimeField<
  TRequired extends boolean = boolean,
  TNullable extends boolean = boolean,
  TDefaultNow extends boolean = boolean,
> extends ContentFieldShared<TRequired, TNullable> {
  defaultNow: TDefaultNow;
  kind: "dateTime";
}

export interface ContentUserField<
  TRequired extends boolean = boolean,
  TNullable extends boolean = boolean,
  TMultiple extends boolean = boolean,
  TOrdered extends boolean = boolean,
> extends ContentFieldShared<TRequired, TNullable> {
  /** A record without an account may carry an attribution. See `field.user()`. */
  historicalAttribution?: boolean;
  kind: "user";
  /** The fewest people the field will accept. See {@link ContentRelationField.min}. */
  min?: number;

  multiple: TMultiple;
  onDelete: ContentOnDelete;

  ordered: TOrdered;
}

export interface ContentContainerField<
  TRequired extends boolean = boolean,
  TDefinition extends AnyContentContainerDefinition =
    AnyContentContainerDefinition,
> extends ContentFieldShared<TRequired, TRequired extends true ? false : true> {
  definition: TDefinition;
  kind: "container";
  localized?: false;
}

interface ContentReferenceCollection {
  kind: "file" | "relation" | "user";
  multiple: true;
}

/**
 * A relation target with a known id strategy. Annotate a `target` thunk with
 * it (`(): ContentRelationTarget<"uuid"> => tags`) when two content type
 * modules import each other and TypeScript falls back to serial ids.
 */
export type ContentRelationTarget<
  TStrategy extends ContentIdStrategy = ContentIdStrategy,
> = AnyContentTypeDefinition & { idStrategy: TStrategy };

export interface ContentRelationField<
  TRequired extends boolean = boolean,
  TNullable extends boolean = boolean,
  TMultiple extends boolean = boolean,
  TOrdered extends boolean = boolean,
  TSelf extends boolean = boolean,
  TTargetStrategy extends ContentIdStrategy = ContentIdStrategy,
  TContainer extends boolean = boolean,
> extends ContentFieldShared<TRequired, TNullable> {
  /** The record lives in the container of the record this points at. */
  container: TContainer;
  kind: "relation";

  min?: number;

  multiple: TMultiple;
  onDelete: ContentOnDelete;

  ordered: TOrdered;

  self: TSelf;
  target: () => ContentRelationTarget<TTargetStrategy>;
}

export interface ContentGroupField<
  TFields = ContentLeafFieldMap,
  TRequired extends boolean = boolean,
  TNullable extends boolean = boolean,
  TLocalized extends boolean = boolean,
> extends ContentFieldShared<TRequired, TNullable> {
  /** Leaves, in declaration order. Scalar kinds only - groups do not nest. */
  fields: TFields;
  kind: "group";
  localized: TLocalized;
}

export interface ContentBlocksField<
  TAllowed extends BlockAllowedSpec = BlockAllowedSpec,
  TLocalized extends boolean = boolean,
> extends ContentFieldShared<false, false> {
  allowed: TAllowed;
  kind: "blocks";
  localized: TLocalized;
  max?: number;
  min?: number;
}

export interface ContentRepeatableField<
  TFields = ContentLeafFieldMap,
> extends ContentFieldShared<false, false> {
  fields: TFields;
  kind: "repeatable";
  /** Upper bound on child rows. Enforced by the generated schema. */
  max?: number;
  /** Lower bound on child rows. Enforced by the generated schema. */
  min?: number;
}

export type ContentFieldDescriptor =
  | ContentBlocksField
  | ContentBooleanField
  | ContentContainerField
  | ContentDateTimeField
  | ContentEnumField
  | ContentFileField
  | ContentGroupField
  | ContentNumberField
  | ContentRelationField
  | ContentRepeatableField
  | ContentRichTextField
  | ContentSlugField
  | ContentTextareaField
  | ContentTextField
  | ContentUserField;

export type ContentFieldKind = ContentFieldDescriptor["kind"];

export type ContentLeafFieldDescriptor =
  | ContentBooleanField
  | ContentDateTimeField
  | ContentEnumField
  | ContentNumberField
  | ContentTextareaField
  | ContentTextField;

export type ContentFieldMap = Record<string, ContentFieldDescriptor>;

/** A group's or repeatable's inner field map. Scalars only. */
export type ContentLeafFieldMap = Record<string, ContentLeafFieldDescriptor>;

export type ContentFieldsConstraint<
  TPublication extends boolean = false,
  TEditorial extends boolean = false,
> = Partial<Record<ContentSystemField, never>> &
  Record<string, { kind: ContentFieldKind }> &
  (TEditorial extends true
    ? Partial<Record<ContentEditorialField, never>>
    : unknown) &
  (TPublication extends true
    ? Partial<Record<ContentPublicationField, never>>
    : unknown);

/** Fields that hold a foreign key to another row. */
export type ContentReferenceField = ContentRelationField | ContentUserField;

// ---------------------------------------------------------------------------
// Value inference
// ---------------------------------------------------------------------------

type ApplyNullable<TValue, TField> = TField extends { nullable: true }
  ? null | TValue
  : TValue;

export type ContentRelationIdOf<TField> = TField extends {
  target: () => { idStrategy: infer TStrategy };
}
  ? ContentIdOfStrategy<TStrategy>
  : number;

export type ContentReferenceIdOf<TField> = TField extends { kind: "relation" }
  ? ContentRelationIdOf<TField>
  : number;

/** The scalar half of {@link ContentFieldValue}, before nullability. */
type ScalarFieldValue<TField> = TField extends { kind: "boolean" }
  ? boolean
  : TField extends { kind: "dateTime" }
    ? Date
    : TField extends { values: readonly (infer TValue)[] }
      ? TValue
      : TField extends { kind: "relation" }
        ? ContentRelationIdOf<TField>
        : TField extends { kind: "container" | "file" | "number" | "user" }
          ? number
          : TField extends { kind: "richText" }
            ? RichTextDocument
            : string;

/** The scalar half of {@link ContentFieldInput}. `dateTime` crosses as ISO. */
type ScalarFieldInput<TField> = TField extends { kind: "boolean" }
  ? boolean
  : TField extends { kind: "dateTime" }
    ? string
    : TField extends { values: readonly (infer TValue)[] }
      ? TValue
      : TField extends { kind: "relation" }
        ? ContentRelationIdOf<TField>
        : TField extends { kind: "container" | "file" | "number" | "user" }
          ? number
          : TField extends { kind: "richText" }
            ? RichTextDocument
            : string;

/** Every leaf of a group, as it comes back. Nested, never flattened. */
type ContentGroupValue<TFields> = Prettify<{
  [K in keyof TFields]: ContentFieldValue<TFields[K]>;
}>;

export type ContentRepeatableRow<TFields> = Prettify<
  {
    [K in keyof TFields]: ContentFieldValue<TFields[K]>;
  } & { id: number }
>;

export type ContentValuesOf<TFields> = CreateValuesOf<TFields, keyof TFields>;

/** The inner field map of one group or repeatable, by name. */
export type ContentInnerFieldsOf<TDefinition, TName> =
  ContentFieldsOf<TDefinition>[keyof ContentFieldsOf<TDefinition> &
    TName] extends {
    fields: infer TInner;
  }
    ? TInner
    : never;

export type ContentRepeatableInputRow<TFields> = Prettify<
  CreateValuesOf<TFields, keyof TFields> & { id?: number }
>;

export type ContentFieldValue<TField> = TField extends { kind: "blocks" }
  ? ContentNode[]
  : TField extends {
        fields: infer TInner;
        kind: "group";
      }
    ? ApplyNullable<ContentGroupValue<TInner>, TField>
    : TField extends { fields: infer TInner; kind: "repeatable" }
      ? ContentRepeatableRow<TInner>[]
      : TField extends ContentReferenceCollection
        ? ContentReferenceIdOf<TField>[]
        : ApplyNullable<ScalarFieldValue<TField>, TField>;

export type ContentFieldInput<TField> = TField extends { kind: "blocks" }
  ? ContentNode[]
  : TField extends {
        fields: infer TInner;
        kind: "group";
      }
    ? ApplyNullable<CreateValuesOf<TInner, keyof TInner>, TField>
    : TField extends { fields: infer TInner; kind: "repeatable" }
      ? ContentRepeatableInputRow<TInner>[]
      : TField extends ContentReferenceCollection
        ? ContentReferenceIdOf<TField>[]
        : ApplyNullable<ScalarFieldInput<TField>, TField>;

export type ContentFieldPatch<TField> = TField extends {
  fields: infer TInner;
  kind: "group";
}
  ? ApplyNullable<
      Prettify<Partial<CreateValuesOf<TInner, keyof TInner>>>,
      TField
    >
  : ContentFieldInput<TField>;

/**
 * Whether the generated column carries a Postgres default. Drives `hasDefault`
 * on the Drizzle column, and therefore `$inferInsert`.
 */
export type HasColumnDefault<TField> = TField extends { kind: "dateTime" }
  ? TField extends { defaultNow: true }
    ? true
    : false
  : TField extends { defaultValue: infer TDefault }
    ? [TDefault] extends [undefined]
      ? false
      : true
    : false;

type RequiredFieldKeys<TFields> = {
  [K in keyof TFields]: TFields[K] extends { required: true } ? K : never;
}[keyof TFields];

// ---------------------------------------------------------------------------
// Shared / localized partition
//
// One rule, stated once as a type and once (in `partitionContentFields`) as
// runtime data: a field is localized when its descriptor carries the literal
// `localized: true`, and shared otherwise. The erased
// `AnyContentTypeDefinition` carries `localized?: boolean`, which does not
// extend `true`, so every field of an erased definition is shared - which is
// exactly how a Stage 1-4 content type behaved before localization existed.
// ---------------------------------------------------------------------------

type LocalizedFieldKeys<TFields> = {
  [K in keyof TFields]: TFields[K] extends { localized: true } ? K : never;
}[keyof TFields];

type SharedFieldKeys<TFields> = Exclude<
  keyof TFields,
  LocalizedFieldKeys<TFields>
>;

type CollectionFieldKeys<TFields> = {
  [K in keyof TFields]: TFields[K] extends { kind: "repeatable" }
    ? K
    : TFields[K] extends ContentReferenceCollection
      ? K
      : never;
}[keyof TFields];

/** Shared fields that are actually stored on the base table. */
type ColumnFieldKeys<TFields> = Exclude<
  SharedFieldKeys<TFields>,
  CollectionFieldKeys<TFields>
>;

type GroupFieldKeys<TFields> = {
  [K in keyof TFields]: TFields[K] extends { kind: "group" } ? K : never;
}[keyof TFields];

type ScalarColumnFieldKeys<TFields> = Exclude<
  ColumnFieldKeys<TFields>,
  GroupFieldKeys<TFields>
>;

type ScalarDisplayFieldKeys<TFields> = Exclude<
  Exclude<keyof TFields, CollectionFieldKeys<TFields>>,
  GroupFieldKeys<TFields>
>;

export type ContentLeafPath<TFields> = string &
  {
    [K in GroupFieldKeys<TFields>]: TFields[K] extends {
      fields: infer TInner;
    }
      ? `${K & string}.${keyof TInner & string}`
      : never;
  }[GroupFieldKeys<TFields>];

/** The canonical dotted path of every repeatable leaf: `"faq.question"`. */
export type ContentRepeatableLeafPath<TFields> = string &
  {
    [K in keyof TFields]: TFields[K] extends {
      fields: infer TInner;
      kind: "repeatable";
    }
      ? `${K & string}.${keyof TInner & string}`
      : never;
  }[keyof TFields];

/**
 * Everything `changedFields` may name, and everything a nested validation error
 * is keyed by: a scalar field, a group **leaf** path, or a collection name.
 *
 * A group never appears whole - `seo` moving is always one or more of
 * `seo.title`, `seo.description`. A collection always appears whole: which
 * child of `faq` moved is a question the revision snapshot answers, not
 * something a cache tag or an event payload branches on.
 */
export type ContentChangedPath<TDefinition> =
  | (CollectionFieldKeys<ContentFieldsOf<TDefinition>> & string)
  | ContentLeafPath<ContentFieldsOf<TDefinition>>
  | (ScalarColumnFieldKeys<ContentFieldsOf<TDefinition>> & string);

/**
 * Field names of a to-many reference - a `relation` or a `user`.
 *
 * One name for both, because the collection API they key is one API: `add`,
 * `remove`, `reorder` and `set` are the same four operations over the same
 * junction rows whether the target is a category or a person.
 */
export type ContentRelationCollectionName<TDefinition> = string &
  {
    [
      K in keyof ContentFieldsOf<TDefinition>
    ]: ContentFieldsOf<TDefinition>[K] extends ContentReferenceCollection
      ? K
      : never;
  }[keyof ContentFieldsOf<TDefinition>];

/** Field names of a repeatable group. */
export type ContentRepeatableFieldName<TDefinition> = string &
  {
    [
      K in keyof ContentFieldsOf<TDefinition>
    ]: ContentFieldsOf<TDefinition>[K] extends { kind: "repeatable" }
      ? K
      : never;
  }[keyof ContentFieldsOf<TDefinition>];

/**
 * The advanced collections of one record, loaded on demand.
 *
 * Deliberately **not** part of {@link ContentSelect}: a to-many relation and a
 * repeatable are each an extra query, and an admin list that returned them
 * would issue one per row. They are batch-loaded for a detail read and for the
 * public projections that ask for them, and nowhere else.
 */
export type ContentAdvancedValues<TDefinition> = Prettify<{
  [
    K in
      | ContentRelationCollectionName<TDefinition>
      | ContentRepeatableFieldName<TDefinition>
  ]: ContentFieldValue<ContentFieldsOf<TDefinition>[K]>;
}>;

/**
 * A create-shaped object over a subset of the field map: required fields stay
 * required, everything else is optional, and each value is inferred from its own
 * descriptor.
 */
type CreateValuesOf<TFields, TKeys extends keyof TFields> = Prettify<
  {
    [K in Exclude<TKeys, RequiredFieldKeys<TFields>>]?: ContentFieldInput<
      TFields[K]
    >;
  } & {
    [K in Extract<TKeys, RequiredFieldKeys<TFields>>]: ContentFieldInput<
      TFields[K]
    >;
  }
>;

// ---------------------------------------------------------------------------
// Admin metadata
// ---------------------------------------------------------------------------

/**
 * `status` and `publishedAt` are addressable in the admin config only once the
 * content type opted into publication.
 */
type ContentPublicationColumn<TPublication extends boolean> =
  TPublication extends true ? ContentPublicationField : never;

/** The same rule for `version`, which only exists with `editorial`. */
type ContentEditorialColumn<TEditorial extends boolean> =
  TEditorial extends true ? ContentEditorialField : never;

/**
 * Every column name the admin config and `indexes` may address: the declared
 * *shared* fields, the system columns, and whichever generated columns the
 * content type opted into.
 *
 * A localized field is absent on purpose. It is not a column on the base table,
 * so an index on it, a sort by it or an equality filter would all address
 * something that does not exist. {@link ContentDisplayColumn} is the wider set,
 * for the surfaces that only ever *render* a value.
 */
type ContentAddressableColumn<
  TFields,
  TPublication extends boolean,
  TEditorial extends boolean,
> =
  | ContentEditorialColumn<TEditorial>
  | ContentPublicationColumn<TPublication>
  | ContentSystemField
  | ScalarColumnFieldKeys<TFields>;

/**
 * Every column name an AdminCP **presentation** surface may address.
 *
 * The addressable set plus the localized scalars, because showing a value and
 * ordering by one are different capabilities: a list cell renders whatever the
 * record's translation in the reader's language holds, while `orderBy` is SQL on
 * the base table and a localized column is not there to sort by.
 */
type ContentDisplayColumn<
  TFields,
  TPublication extends boolean,
  TEditorial extends boolean,
> =
  | ContentEditorialColumn<TEditorial>
  | ContentPublicationColumn<TPublication>
  | ContentSystemField
  | ScalarDisplayFieldKeys<TFields>;

type ContentReferenceListFieldKeys<TFields> = string &
  {
    [K in keyof TFields]: TFields[K] extends {
      kind: "relation" | "user";
      multiple: true;
    }
      ? K
      : never;
  }[keyof TFields];

type ContentSingleFileFieldKeys<TFields> = string &
  {
    [K in keyof TFields]: TFields[K] extends { kind: "file"; multiple: false }
      ? K
      : never;
  }[keyof TFields];

export interface ContentAdminListConfig<
  TFields = ContentFieldMap,
  TPublication extends boolean = boolean,
  TEditorial extends boolean = boolean,
> {
  /**
   * Columns shown in the DataTable, in order. Defaults to every shared field.
   *
   * A localized field may be named here: its cell shows the value from the
   * record's translation in the reader's own language. Ordering and filtering
   * still address the base table, so `orderableFields` stays shared-only.
   */
  columns?: (
    | ContentDisplayColumn<TFields, TPublication, TEditorial>
    | ContentReferenceListFieldKeys<TFields>
  )[];
  /** Direction of the initial sort. */
  defaultOrder?: "asc" | "desc";
  /** Column of the initial sort. */
  defaultOrderBy?: ContentAddressableColumn<TFields, TPublication, TEditorial>;
  /**
   * Allowlist for `orderBy`. System columns - and the publication columns when
   * enabled - are always allowed and need no entry here.
   */
  orderableFields?: ScalarColumnFieldKeys<TFields>[];
  /**
   * `text`, `textarea` and `slug` fields the list's search box matches. A
   * localized field matches its value in any language.
   */
  searchableFields?: ScalarDisplayFieldKeys<TFields>[];
  /** A single `field.file()` used as each row's thumbnail in the list. */
  thumbnailField?: ContentSingleFileFieldKeys<TFields>;
}

/**
 * How the AdminCP presents a create or an edit form.
 *
 * `dialog` is the default and always will be: every content type written before
 * this existed keeps the screen it had, and opting into `page` is one line.
 */
export type ContentAdminFormMode = (typeof CONTENT_ADMIN_FORM_MODES)[number];

/**
 * One AdminCP action's presentation.
 *
 * An object rather than a bare string so the shape has somewhere to grow - and
 * so `create: { mode: "page" }` reads the same as every other block in the
 * descriptor.
 */
export interface ContentAdminActionConfig {
  mode?: ContentAdminFormMode;
}

/**
 * One titled group of fields in the generated form.
 *
 * Carries a `name`, never a heading: the heading is a translation, looked up at
 * `{pluginId}.content.{entity}.form.{name}.title` with `.desc` beside it. A
 * literal string here would be one English heading for every reader, in the one
 * file where the content type is defined once and read in every language.
 */
export interface ContentAdminFormSection<TFields = ContentFieldMap> {
  /**
   * Fields placed in this section, in order.
   *
   * Every field of the form belongs to exactly one section, so a name repeated
   * across two sections is a define-time error rather than a field rendered
   * twice into one payload.
   */
  fields: (keyof TFields)[];
  /**
   * Stable identifier, and the i18n key segment. Lowercase, `a-z0-9_`.
   *
   * Renaming it changes which message the heading reads, exactly as renaming a
   * field changes which message labels it.
   */
  name: string;
}

export interface ContentAdminConfig<
  TFields = ContentFieldMap,
  TPublication extends boolean = boolean,
  TEditorial extends boolean = boolean,
> {
  /**
   * Field holding a colour, shown as a swatch beside the title in pickers and
   * cells.
   *
   * A **display** projection like {@link ContentAdminConfig.titleField}, and a
   * shared column rather than a localized one: a colour is a property of the
   * record, not of the language somebody reads it in. Left out, an option is its
   * name alone - which is right for most content types and wrong for the handful
   * whose whole point is that they are colour-coded.
   */
  colorField?: null | string;
  /**
   * Presentation of the create form: a centred `"dialog"`, a `"sheet"` sliding
   * in from the right, or its own `"page"`. Defaults to `{ mode: "dialog" }`.
   */
  create?: ContentAdminActionConfig;
  /** Presentation of the edit form, like `create`. Defaults to `{ mode: "dialog" }`. */
  edit?: ContentAdminActionConfig;
  /**
   * Which fields the generated form renders, in order, and how they are grouped.
   *
   * Shared and localized alike: there is one form, and a localized field renders
   * with its own language switcher inside it. Where the value is *stored* is the
   * engine's business, not the form's.
   *
   * `sections` groups them into titled cards and *is* the field list when
   * present, so `fields` alongside it would be a second, disagreeing answer to
   * the same question - declaring both is a define-time error. Neither is
   * required: without them the form renders every field, flat, as it always has.
   */
  form?: {
    fields?: (keyof TFields)[];
    sections?: ContentAdminFormSection<TFields>[];
  };
  /** Columns, ordering and search of the generated list screen. */
  list?: ContentAdminListConfig<TFields, TPublication, TEditorial>;
  /** Show the content type in the AdminCP sidebar. Defaults to `true`. */
  navigation?: boolean;
  /**
   * Where the generated screens live under `/admin/`. Defaults to the id
   * with its dots as slashes: `blog.post` -> `blog/post`.
   *
   * The one part of a content type that is **read by people rather than by code**,
   * which is why it is the one part allowed to disagree with the id. `blog.post`
   * stays the event name, the permission key and the message key - none of which
   * anybody types - while the screen it opens is called "Articles" everywhere else
   * in the AdminCP, so `blog/articles` is what its address should say.
   *
   * Lowercase segments of letters, digits and dashes, separated by `/`. Site-wide
   * unique: `/admin/{path}` carries no plugin id, so two content types sharing a
   * path would claim one URL - see `validateContentTypes`. The first segment
   * cannot be `core`, which the AdminCP's own pages use.
   */
  path?: string;
  /**
   * Staff permission module name. Defaults to the content type's own id without
   * its plugin segment: `blog.post` -> `post`, `example.kb.article` ->
   * `kb_article`.
   *
   * Derived from the id rather than from a display name, because the id is the
   * one thing about a content type that is never rewritten for how it reads. A
   * permission module is stored on every role that grants it, so a name that
   * moves when somebody improves the wording of a heading moves those grants
   * with it.
   */
  permissionModule?: string;
  /**
   * Field used as the human-readable title in toasts and relation pickers.
   *
   * A **display** projection rather than a storage or ordering concern, so a
   * localized field is allowed: the AdminCP resolves it in the reader's own
   * language, which is the honest answer for a record whose every text field is
   * localized. Nothing about `orderBy`, filters or indexes changes - those still
   * address the base table.
   *
   * `null` says the content type genuinely has no title. Left `undefined` the
   * first shared text field is picked, falling back to the first localized one -
   * which beats `#123` for a category whose only shared column is a colour.
   */
  titleField?: null | ScalarDisplayFieldKeys<TFields>;
}

/**
 * `admin` after `defineContentType` has filled in every default.
 *
 * Deliberately not generic over the field map: keeping `keyof TFields` here
 * would make `ContentTypeDefinition` invariant, and a concrete definition could
 * no longer be assigned to `AnyContentTypeDefinition` - which every relation
 * thunk and every registry needs. Field names are validated at define time, so
 * the narrower type bought nothing.
 */
export interface ResolvedContentAdminConfig {
  /** Shared column holding a colour swatch for pickers, or `null`. */
  colorField: null | string;
  create: { mode: ContentAdminFormMode };
  edit: { mode: ContentAdminFormMode };
  /**
   * `fields` is always the flat list the form renders, sections or not - so
   * every consumer that only asks "which fields" keeps one place to ask. An
   * empty `sections` says "render them flat", which is the default.
   */
  form: {
    fields: string[];
    sections: { fields: string[]; name: string }[];
  };
  list: {
    columns: string[];
    defaultOrder: "asc" | "desc";
    defaultOrderBy: string;
    orderableFields: string[];
    searchableFields: string[];
    thumbnailField: null | string;
  };
  navigation: { enabled: boolean };
  /** The path under `/admin/`, e.g. `blog/articles`. Never empty. */
  path: string;
  titleField: null | string;
}

/**
 * Authoring shape - column names are checked against the field map.
 *
 * A declared index and a generated one covering the same columns collapse into
 * a single index; see `resolveContentIndexes`.
 */
export interface ContentIndexInput<
  TFields = ContentFieldMap,
  TPublication extends boolean = boolean,
  TEditorial extends boolean = boolean,
> {
  /** Defaults to `<table>_<columns>_idx`, or `_key` when unique. */
  name?: string;
  /** Indexed columns, in order: shared fields, group leaf paths, system and option columns. */
  on: [
    ContentIndexColumn<TFields, TPublication, TEditorial>,
    ...ContentIndexColumn<TFields, TPublication, TEditorial>[],
  ];
  /** Creates a unique index. Defaults to `false`. */
  unique?: boolean;
}

/**
 * Everything an index may name.
 *
 * The addressable columns, plus every **group leaf** by its canonical path. A
 * leaf is an ordinary column under a generated name, so `{ on: ["seo.title"] }`
 * compiles to exactly the index `{ on: ["title"] }` would have.
 *
 * Repeatable leaves and to-many relations are deliberately absent: neither is a
 * column on the base table, so an index over one would have to be an index on a
 * different table - which the child and junction tables already carry. Naming
 * one is a compile error here and a definition-time error at runtime, rather
 * than something silently dropped.
 */
type ContentIndexColumn<
  TFields,
  TPublication extends boolean,
  TEditorial extends boolean,
> = (
  | ContentAddressableColumn<TFields, TPublication, TEditorial>
  | ContentLeafPath<TFields>
) &
  string;

/**
 * Stored shape. Non-generic for the same reason as
 * {@link ResolvedContentAdminConfig} - `keyof TFields` would make
 * `ContentTypeDefinition` invariant.
 */
export interface ContentIndexConfig {
  name?: string;
  on: string[];
  unique?: boolean;
}

/**
 * An index after `defineContentType` has expanded the automatic ones, resolved
 * every name and dropped the duplicates. This is what the table generator
 * materialises, one to one.
 */
export interface ResolvedContentIndex {
  name: string;
  on: string[];
  unique: boolean;
}

// ---------------------------------------------------------------------------
// Publication
// ---------------------------------------------------------------------------

export interface ResolvedContentPublicationConfig<
  TEnabled extends boolean = boolean,
> {
  enabled: TEnabled;
}

/**
 * The two generated columns, present only when publication is enabled.
 *
 * `AnyContentTypeDefinition` carries `enabled: boolean`, which does not extend
 * `true`, so the erased definition resolves to the empty branch - generic code
 * sees a row without them, exactly as it did in Stage 1.
 */
type ContentPublicationColumns<TDefinition> = TDefinition extends {
  publication: { enabled: true };
}
  ? { publishedAt: Date | null; status: ContentPublicationStatus }
  : Record<never, never>;

export interface ResolvedContentVisibilityConfig<
  TEnabled extends boolean = boolean,
> {
  enabled: TEnabled;
}

type ContentVisibilityColumns<TDefinition> = TDefinition extends {
  visibility: { enabled: true };
}
  ? { hiddenAt: Date | null; hiddenBy: null | number }
  : Record<never, never>;

/** Options for `reports`. Every field named here must be a field of the content type. */
export interface ContentReportsConfig<TField extends string = string> {
  /**
   * Let authors report their own records too - for a comment, a way to ask the
   * moderators to look at something they wrote. Off by default: the Report
   * button skips the author's own records.
   */
  selfReport?: boolean;
  /**
   * Fields copied into the report when it is filed, so moderators see what was
   * reported even after an edit. Self-contained kinds only (text, textarea,
   * rich text, slug, number, boolean, enum, date, file). Defaults to the public
   * text, textarea, rich text, enum and file fields other than the title field.
   */
  snapshotFields?: TField[];
  /**
   * A text, textarea, slug or rich text field used as the report's title. A
   * rich text field gives its first 120 characters as plain text - the way to
   * title a comment, which has no title of its own. Defaults to
   * `admin.titleField` when it is public, otherwise none.
   */
  titleField?: TField;
}

/** `true` for the defaults, an options object, or `false`/omitted to disable reporting. */
export type ContentReportsInput<TField extends string = string> =
  | boolean
  | ContentReportsConfig<TField>;

/** Options for `reactions`. */
export interface ContentReactionsConfig {
  /**
   * Reactions move the author's reputation by each reaction's points. Needs
   * an author field (`search.authorField` or `publicWrite.ownership`); on by
   * default when there is one.
   */
  reputation?: boolean;
}

/**
 * `true` for the defaults, an options object, or `false`/omitted to disable
 * reactions. Which reactions, how many per item and how many a day are role
 * settings in the AdminCP.
 */
export type ContentReactionsInput = boolean | ContentReactionsConfig;

export interface ResolvedContentReactionsConfig {
  enabled: boolean;
  reputation: boolean;
}

/** Options for `tags`. */
export interface ContentTagsConfig {
  /**
   * Whether authors may type a label that is not in the vocabulary yet and
   * use it at once. Only `false` is supported: tags come from the vocabulary
   * staff curate in AdminCP -> Content -> Tags. Members whose role has
   * "Suggest new tags" can still suggest one; it waits for staff approval.
   * Defaults to `false`.
   */
  allowCreate?: false;
  /**
   * How many tags one record may carry, 1-20. Defaults to `5`.
   */
  max?: number;
}

/**
 * `true` for the defaults, an options object, or `false`/omitted to leave the
 * content type untagged.
 */
export type ContentTagsInput = boolean | ContentTagsConfig;

/** Whether a `tags` input turns tagging on, as a type. */
export type ContentTagsEnabled<TTags> = TTags extends false | undefined
  ? false
  : TTags extends ContentTagsConfig | true
    ? true
    : boolean;

export interface ResolvedContentTagsConfig<TEnabled extends boolean = boolean> {
  /** Always `false`: tags come from the curated vocabulary. */
  allowCreate: false;
  enabled: TEnabled;
  /** Most tags one record may carry; `0` when tagging is off. */
  max: number;
}

/** One tag as readers see it on a record and in search. */
export interface ContentTagSummary {
  id: number;
  label: string;
  slug: string;
}

/**
 * One tag as an author picks it. `pending` marks a suggestion waiting for
 * staff: saved with the record, hidden from readers until approved.
 */
export interface ContentTagChoice extends ContentTagSummary {
  pending?: boolean;
  /** Staff list it first in the picker. */
  recommended?: boolean;
  /** Only some roles may add it, and the author is in one of them. */
  restricted?: boolean;
}

/** The `tags` value of a write payload: stable tag ids, in display order. */
export type ContentTagValues<TDefinition> = TDefinition extends {
  tags: { enabled: true };
}
  ? { tags?: number[] }
  : Record<never, never>;

/** The `tags` a public read returns: the record's active tags. */
export type ContentTagReadValues<TDefinition> = TDefinition extends {
  tags: { enabled: true };
}
  ? { tags: ContentTagSummary[] }
  : Record<never, never>;

/**
 * `true` lets signed-in members follow records of this type and hear about
 * new comments and replies in their thread. Needs `publicApi`.
 */
export type ContentFollowInput = boolean;

export interface ResolvedContentFollowConfig<
  TEnabled extends boolean = boolean,
> {
  enabled: TEnabled;
}

/**
 * `true` lets moderators - and authors, when a role allows it - close a record
 * to new comments and replies in its thread. Needs `publicApi`.
 */
export type ContentCloseInput = boolean;

export interface ResolvedContentCloseConfig<
  TEnabled extends boolean = boolean,
> {
  enabled: TEnabled;
}

/**
 * `true` counts how often records of this type are opened, guests included.
 * Needs `publicApi`.
 */
export type ContentViewsInput = boolean;

export interface ResolvedContentViewsConfig {
  enabled: boolean;
}

/**
 * Options for `move`: the field a record is filed under, which the Move action
 * rewrites - a `field.container()` (a forum) or a `field.relation()` to another
 * content type (a blog category).
 */
export interface ContentMoveInput<TField extends string = string> {
  /**
   * The container or relation field records move between. Not a relation that
   * follows its parent's container (`container: true`) or points at its own
   * content type.
   */
  field: TField;
}

/** `true` when `move` names a field, as a literal the event map can gate on. */
export type ContentMoveEnabled<TMove> = boolean &
  (TMove extends false | undefined ? false : true);

export interface ResolvedContentMoveConfig<TEnabled extends boolean = boolean> {
  enabled: TEnabled;
  /** The field the Move action rewrites, or `null` when `move` is off. */
  field: null | string;
  /**
   * A `multiple: true` relation: a moved record ends up filed under exactly the
   * one target it was moved to.
   */
  multiple: boolean;
}

/** Options for `autoTranslate`. */
export interface ContentAutoTranslateConfig<TField extends string = string> {
  /**
   * `richText` and `text` fields in `publicApi.fields` that readers may get
   * machine-translated into their language, such as a body and a title. A
   * `text` field translates as plain text and comes back as a string. Each
   * field is translated, stored and versioned on its own; give a short field
   * the language of a longer one with `languageFrom`.
   *
   * A localized field (`localized: true`) needs `localization.fallback:
   * "default"`: an editor's translation in the reader's language always wins,
   * and only the default-language text served in its place is translated.
   */
  fields: readonly TField[];
  /**
   * A field whose confidently detected language also stands for another,
   * usually a short one that borrows a longer one's: `{ summary: "body" }`.
   * Both must be in `fields`.
   */
  languageFrom?: Partial<Record<TField, TField>>;
}

/** An options object, or `false`/omitted to keep the content type out of automatic translation. */
export type ContentAutoTranslateInput<TField extends string = string> =
  | ContentAutoTranslateConfig<TField>
  | false;

export interface ResolvedContentAutoTranslateField {
  /** The field whose detected language is used when this one is too short to tell. */
  languageFrom: null | string;
  /** Lives in the translation table: its source language is the served one. */
  localized: boolean;
  name: string;
}

export interface ResolvedContentAutoTranslateConfig {
  enabled: boolean;
  fields: ResolvedContentAutoTranslateField[];
}

export interface ContentThreadInput<TField extends string = string> {
  /** Deepest nesting level a reply may sit at. 1 is a flat list. Defaults to 8. */
  maxDepth?: number;
  /** A to-one, nullable `field.relation({ self: true })` - the reply being answered. */
  parent: TField;
  /** A required, to-one `field.relation({ target })` - the record the thread belongs to. */
  root: TField;
}

export interface ResolvedContentThreadConfig {
  enabled: boolean;
  maxDepth: number;
  parentField: string;
  rootField: string;
}

export interface ResolvedContentReportsConfig<
  TEnabled extends boolean = boolean,
> {
  enabled: TEnabled;
  selfReport: boolean;
  snapshotFields: string[];
  titleField: null | string;
}

export interface ContentDuplicationConfig {
  /**
   * Append a translated "(copy)" to the copy's title. Applied by default when
   * `admin.titleField` is a text field; `true` makes that a requirement and
   * `false` turns it off.
   */
  titleSuffix?: boolean;
}

export interface ResolvedContentDuplicationConfig<
  TEnabled extends boolean = boolean,
> {
  enabled: TEnabled;
  titleSuffixField: null | string;
}

export type ContentDuplicationInput = boolean | ContentDuplicationConfig;

export type ContentDuplicationEnabled<TDuplication> =
  ContentOptionEnabled<TDuplication>;

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Everything `publicApi.fields` may name.
 *
 * Scalar fields and a few generated columns, as before - plus, in Stage 6,
 * **leaf paths**. A group or a repeatable is never exposed whole: naming `seo`
 * would publish `seo.indexable` because somebody wanted `seo.title`, and that is
 * exactly the accident leaf-level allowlisting exists to prevent. A to-many
 * relation *is* named whole, because its value is a list of identifiers and
 * there is no sub-part of one to keep private.
 */
export type ContentPublicExposableField<TFields> =
  | (typeof CONTENT_PUBLIC_EXPOSABLE_COLUMNS)[number]
  | ContentLeafPath<TFields>
  | ContentRepeatableLeafPath<TFields>
  | (ExposableFlatFieldKeys<TFields> & string);

/**
 * Field names `publicApi.fields` may name directly, localized ones included: a
 * public localized read joins the translation it is serving, so where a value is
 * stored is a fact about the query rather than about the response.
 *
 * Groups and repeatables are subtracted because they are exposed leaf by leaf.
 */
type ExposableFlatFieldKeys<TFields> = Exclude<
  keyof TFields,
  | GroupFieldKeys<TFields>
  | {
      [K in keyof TFields]: TFields[K] extends { kind: "repeatable" }
        ? K
        : never;
    }[keyof TFields]
>;

/**
 * Opts a content type into a generated, read-only public API.
 *
 * Requires `publication: true` and exactly one exposed slug field, both checked
 * at definition time. Enabling publication on its own never makes anything
 * public - this block is the only thing that does, by being present.
 */
/**
 * The `field.user()` fields `publicApi.people` may name: top-level and shared.
 * A to-one field is published as a {@link ContentPublicPerson}, a to-many one
 * as an ordered list of them.
 */
export type ContentPublicPersonField<TFields> = string &
  {
    [K in keyof TFields]: TFields[K] extends { kind: "user" }
      ? TFields[K] extends { localized: true }
        ? never
        : K
      : never;
  }[keyof TFields];

export interface ContentPublicApiConfig<
  TField extends string = string,
  TPath extends string = string,
  TPeople extends string = string,
  TListField extends string = TField,
> {
  /** Direction of the list route's default order. */
  defaultOrder?: "asc" | "desc";
  /** Defaults to `publishedAt`. Must be orderable. */
  defaultOrderBy?: "publishedAt" | TField;
  /** The allowlist. There is no wildcard - a new field is private until listed. */
  fields: readonly [TField, ...TField[]];
  /** Equality filters the list route accepts. Defaults to none. */
  filterableFields?: readonly TField[];
  /**
   * The fields a list row carries - a subset of `fields`, checked at definition
   * time. Defaults to `fields`. Lets a list skip a heavy `body` or a gallery the
   * detail route still serves. The list route's response schema and
   * `ContentPublicListRow` carry exactly these fields (plus `people` and, when
   * localized, `locale`).
   */
  listFields?: readonly [TListField, ...TListField[]];
  /** Columns `orderBy` accepts, besides `publishedAt`. Defaults to none. */
  orderableFields?: readonly TField[];
  /** One lowercase URL segment, e.g. `articles`. Never `admin`. */
  path: TPath;
  /**
   * User fields published as a person summary (name, avatar, role) - an
   * explicit opt-in, since `fields` never exposes a user. A to-one field is one
   * person or `null`; a `multiple: true` field is a list in its stored order,
   * without deleted users. Defaults to none.
   */
  people?: readonly TPeople[];
  /** Columns `search` scans. Defaults to none. */
  searchableFields?: readonly TField[];
}

/**
 * `publicApi` after `defineContentType` has filled in every default.
 *
 * Generic over the exposed field-name *union* and nothing else. `keyof TFields`
 * here would make `ContentTypeDefinition` invariant and break assignability to
 * `AnyContentTypeDefinition` - the exact trap `ResolvedContentAdminConfig`
 * documents. A `TField[]` stays covariant, so `("title" | "slug")[]` is still a
 * `string[]`.
 */
export interface ResolvedContentPublicApiConfig<
  TField extends string = string,
  TEnabled extends boolean = boolean,
  TPath extends string = string,
  TPeople extends string = string,
  TListField extends string = string,
> {
  defaultOrder: "asc" | "desc";
  defaultOrderBy: string;
  enabled: TEnabled;
  fields: TField[];
  filterableFields: string[];
  /** What a list row carries. Absent means the same as `fields`. */
  listFields?: TListField[];
  orderableFields: string[];
  path: TPath;
  /** User fields published as a {@link ContentPublicPerson}. */
  people: TPeople[];
  searchableFields: string[];
  /** The exposed slug field the detail route resolves by. */
  slugField: string;
}

export type ContentPublicWritableKind =
  (typeof CONTENT_PUBLIC_WRITABLE_KINDS)[number];

export type ContentPublicWritableField<TFields> = string &
  {
    [K in keyof TFields]: TFields[K] extends { localized: true }
      ? never
      : TFields[K] extends { kind: "slug"; source: string }
        ? never
        : TFields[K] extends { generated: true; kind: "slug" }
          ? never
          : TFields[K] extends { kind: ContentPublicWritableKind }
            ? K
            : never;
  }[keyof TFields];

export type ContentPublicOwnershipField<TFields> = string &
  {
    [K in keyof TFields]: TFields[K] extends { kind: "user"; multiple: false }
      ? TFields[K] extends { localized: true }
        ? never
        : K
      : never;
  }[keyof TFields];

/** The generated public create route. */
export interface ContentPublicWriteCreateConfig<
  TField extends string = string,
> {
  /** Require a captcha token on create. Defaults to `false`. */
  captcha?: boolean;
  /** The fields a visitor may send. Anything else in the payload is rejected. */
  fields: readonly [TField, ...TField[]];
  /** Status a publicly created record starts in. Defaults to `"draft"`. */
  status?: ContentPublicationStatus;
}

/** The generated public update route. */
export interface ContentPublicWriteUpdateConfig<
  TField extends string = string,
> {
  /** The fields a visitor may change. Container fields cannot be moved here. */
  fields: readonly [TField, ...TField[]];
  /**
   * Owners may edit their own records. Defaults to `true`. Moderators with the
   * content type's `can_edit` moderator permission may edit any record.
   */
  own?: boolean;
}

/**
 * Public writing for signed-in users. At least one of `create` and `update`
 * is required; there is no public delete.
 */
export interface ContentPublicWriteConfig<
  TField extends string = string,
  TOwner extends string = string,
> {
  create?: ContentPublicWriteCreateConfig<TField>;
  /**
   * A single, shared `field.user()` holding the record's owner. The server
   * sets it from the session on create; it is never read from the payload.
   */
  ownership: { field: TOwner };
  update?: ContentPublicWriteUpdateConfig<TField>;
}

export type ContentPublicWriteInput<
  TPublicEnabled extends boolean,
  TField extends string,
  TOwner extends string,
> = TPublicEnabled extends true
  ? ContentPublicWriteConfig<TField, TOwner> | false
  : false;

export interface ResolvedContentPublicWriteConfig<
  TCreateField extends string = string,
  TUpdateField extends string = string,
  TCreateEnabled extends boolean = boolean,
  TUpdateEnabled extends boolean = boolean,
> {
  create: {
    captcha: boolean;
    enabled: TCreateEnabled;
    fields: TCreateField[];
    status: ContentPublicationStatus;
  };
  enabled: boolean;
  ownerField: null | string;
  update: { enabled: TUpdateEnabled; fields: TUpdateField[]; own: boolean };
}

type PublicWriteFieldsOf<TBlock> = TBlock extends {
  fields: readonly (infer TField extends string)[];
}
  ? TField
  : never;

export type ContentPublicWriteResolved<TWrite> = [TWrite] extends [
  false | undefined,
]
  ? ResolvedContentPublicWriteConfig<string, string, false, false>
  : [TWrite] extends [{ ownership: unknown }]
    ? ResolvedContentPublicWriteConfig<
        TWrite extends { create: infer TCreate }
          ? PublicWriteFieldsOf<TCreate>
          : never,
        TWrite extends { update: infer TUpdate }
          ? PublicWriteFieldsOf<TUpdate>
          : never,
        TWrite extends { create: object } ? true : false,
        TWrite extends { update: object } ? true : false
      >
    : ResolvedContentPublicWriteConfig;

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

/** Field names of one or more kinds, as a union. */
export type ContentFieldNamesOfKind<TFields, TKind extends string> = string &
  {
    [K in keyof TFields]: TFields[K] extends { kind: TKind } ? K : never;
  }[keyof TFields];

/**
 * Fields `move.field` may name: a container, or a relation that neither
 * follows its parent's container nor points at its own content type.
 */
export type ContentMoveFieldOf<TFields> = string &
  {
    [K in keyof TFields]: TFields[K] extends { kind: "container" }
      ? K
      : TFields[K] extends { container: true } | { self: true }
        ? never
        : TFields[K] extends { kind: "relation" }
          ? K
          : never;
  }[keyof TFields];

/**
 * Leaf paths of one or more kinds, inside the named container kind.
 *
 * `TContainer` is what separates "a group leaf, which is a column on the row"
 * from "a repeatable leaf, which is a column on a child row": a search title has
 * to be one value, so it may come from the first and never from the second.
 */
type ContentLeafPathsOfKind<
  TFields,
  TKind extends string,
  TContainer extends string,
> = string &
  {
    [K in keyof TFields]: TFields[K] extends {
      fields: infer TInner;
      kind: TContainer;
    }
      ? {
          [L in keyof TInner]: TInner[L] extends { kind: TKind }
            ? `${K & string}.${L & string}`
            : never;
        }[keyof TInner]
      : never;
  }[keyof TFields];

/** Field names of one or more kinds that also accept no `null`. */
type ContentNonNullableFieldNamesOfKind<
  TFields,
  TKind extends string,
> = string &
  {
    [K in keyof TFields]: TFields[K] extends { kind: TKind; nullable: false }
      ? K
      : never;
  }[keyof TFields];

/**
 * Field names `search.titleField` accepts.
 *
 * Three rules, one `Extract`: `TPublicField` is the public allowlist, so a field
 * that is not published cannot be indexed; the kind union keeps prose out of the
 * title slot; and the field cannot be nullable, because a `null` heading is not a
 * search result. That is why a private field is a compile error and not a lint.
 */
export type ContentSearchTitleField<
  TFields,
  TPublicField extends string,
> = Extract<
  TPublicField,
  | ContentNonNullableFieldNamesOfKind<
      TFields,
      (typeof CONTENT_SEARCH_TITLE_KINDS)[number]
    >
  | ContentSearchTitleRelationNames<TFields>
>;

type ContentSearchTitleRelationNames<TFields> = string &
  {
    [K in keyof TFields]: TFields[K] extends {
      kind: "relation";
      multiple: false;
      nullable: false;
      self: false;
    }
      ? K
      : never;
  }[keyof TFields];

/**
 * The generated tables a to-many relation and a repeatable field each get.
 *
 * Resolved once by `defineContentType` and read by the table generator, the
 * services and the migration docs alike, so the name a migration creates and the
 * name a query addresses can never drift. Names are clamped to Postgres'
 * 63-character identifier limit with a deterministic fingerprint, the same way
 * index and translation table names already are.
 */
export interface ContentRelationJunction {
  /** The source field this junction belongs to. */
  field: string;
  /** `(itemId, position)`, so an ordered relation has no duplicate slots. */
  positionIndexName: string;
  /** `<table>_<field>_pk` on `(itemId, relatedItemId)`. */
  primaryKeyName: string;
  /** `<table>_<field>_related_idx` - the reverse lookup and the FK's index. */
  relatedIndexName: string;
  tableName: string;
}

export interface ContentRepeatableTable {
  field: string;
  /** `(itemId, position)`, unique: two children cannot share a slot. */
  positionIndexName: string;
  tableName: string;
}

export type ContentSearchAuthorField<TFields> = ContentFieldNamesOfKind<
  TFields,
  "user"
>;

export type ContentSearchDescriptionField<
  TFields,
  TPublicField extends string,
> = Extract<
  TPublicField,
  | ContentFieldNamesOfKind<
      TFields,
      (typeof CONTENT_SEARCH_DESCRIPTION_KINDS)[number]
    >
  | ContentLeafPathsOfKind<
      TFields,
      (typeof CONTENT_SEARCH_DESCRIPTION_KINDS)[number],
      "group"
    >
>;

/**
 * Field names and leaf paths `search.contentFields` accepts.
 *
 * Widest of the three, and the only one that reaches into a **repeatable**:
 * `faq.question` is many values rather than one, which rules it out as a
 * heading but makes it exactly the kind of prose a body should carry. The
 * values are concatenated in position order - see `contentSearchDocument`.
 */
export type ContentSearchTextField<
  TFields,
  TPublicField extends string,
> = Extract<
  TPublicField,
  | ContentFieldNamesOfKind<TFields, (typeof CONTENT_SEARCH_TEXT_KINDS)[number]>
  | ContentLeafPathsOfKind<
      TFields,
      (typeof CONTENT_SEARCH_TEXT_KINDS)[number],
      "group"
    >
  | ContentLeafPathsOfKind<
      TFields,
      (typeof CONTENT_SEARCH_TEXT_KINDS)[number],
      "repeatable"
    >
>;

/**
 * Opts a content type into automatic search synchronization.
 *
 * Requires `publication` *and* `publicApi`: only published rows are ever
 * public in the index, and every indexed field has to be publicly readable already - a
 * private value would otherwise leak through a result snippet, a highlighted
 * match, ranking, or the mere fact that a record matched an exact-match probe.
 *
 * Generic over the three field-name *unions* rather than over the field map, so
 * `defineContentType` can infer each one from the literal it was given and then
 * check it against `ContentSearchTitleField` and friends. Spelling those out
 * inside the property types instead looks equivalent and is not: `TPublicField`
 * falls back to its constraint while the argument that infers it is still being
 * checked, and a private field name would slip through.
 */
export interface ContentSearchConfig<
  TTitle extends string = string,
  TDescription extends string = string,
  TText extends string = string,
  TAuthor extends string = string,
> {
  /** A top-level `field.user()` credited as the result's author. */
  authorField?: TAuthor;
  /** Concatenated into the indexed body, in order. At least one. */
  contentFields: readonly [TText, ...TText[]];
  /**
   * The record this one belongs to in results - a `field.container()` (needs a
   * `pathTemplate`) or a to-one `field.relation()` (must not have one).
   * Defaults to the relation `titleField` borrows its title from, if any.
   */
  context?: ContentSearchContextInput;
  /** Prepended to the indexed body so it shows up in result excerpts. */
  descriptionField?: TDescription;
  /** A shared, single `field.file()` in `publicApi.fields`, shown beside the result. */
  imageField?: string;
  /**
   * The result's URL, relative to the site root, with exactly one `{slug}`
   * placeholder, e.g. `/blog/{slug}`. The locale prefix is added by the i18n
   * routing, not the template.
   */
  pathTemplate: string;
  /** The result heading. Weighted above the body by the index. */
  titleField: TTitle;
}

export interface ContentSearchContextInput {
  field: string;
  pathTemplate?: string;
}

export interface ResolvedContentSearchContext {
  field: string;
  kind: "container" | "relation";
  pathTemplate: string;
}

export type ContentOptionEnabled<TOption> = [TOption] extends [object | true]
  ? true
  : false;

export type ContentSearchEnabled<TSearch> = ContentOptionEnabled<TSearch>;

/**
 * `search` after `defineContentType` has filled in every default.
 *
 * Generic over `enabled` for the same reason `publication` and `publicApi` are:
 * a widened `boolean` would make every definition equally (un)searchable, so
 * `SearchableContentTypeDefinition` would only ever match after a cast.
 */
export interface ResolvedContentSearchConfig<
  TEnabled extends boolean = boolean,
> {
  authorField: null | string;
  contentFields: string[];
  context: null | ResolvedContentSearchContext;
  descriptionField: null | string;
  enabled: TEnabled;
  imageField: null | string;
  pathTemplate: string;
  titleField: string;
}

// ---------------------------------------------------------------------------
// Delivery (Stage 8)
// ---------------------------------------------------------------------------

export type ContentSitemapChangeFrequency =
  (typeof CONTENT_SITEMAP_CHANGE_FREQUENCIES)[number];

/**
 * Field names and group leaf paths `delivery.seo` may name, of one or more kinds.
 *
 * Three rules, one `Extract`, and they are the same three `ContentSearchTitleField`
 * enforces for the same reasons: `TPublicField` is the public allowlist, so a
 * private field cannot become a `<title>`; the kind union keeps prose out of a
 * title slot and a number out of a description; and a **repeatable** leaf is
 * absent, because a page has one title and a repeatable has many values.
 */
export type ContentDeliveryTextField<
  TFields,
  TPublicField extends string,
  TKind extends string,
> = Extract<
  TPublicField,
  | ContentFieldNamesOfKind<TFields, TKind>
  | ContentLeafPathsOfKind<TFields, TKind, "group">
>;

/** Field names `delivery.seo.titleField` and its fallback accept. */
export type ContentDeliveryTitleField<
  TFields,
  TPublicField extends string,
> = ContentDeliveryTextField<
  TFields,
  TPublicField,
  (typeof CONTENT_DELIVERY_TITLE_KINDS)[number]
>;

/** Field names `delivery.seo.descriptionField` and its fallback accept. */
export type ContentDeliveryDescriptionField<
  TFields,
  TPublicField extends string,
> = ContentDeliveryTextField<
  TFields,
  TPublicField,
  (typeof CONTENT_DELIVERY_DESCRIPTION_KINDS)[number]
>;

/** Field names `delivery.seo.noIndexField` accepts. */
export type ContentDeliveryNoIndexField<
  TFields,
  TPublicField extends string,
> = ContentDeliveryTextField<
  TFields,
  TPublicField,
  (typeof CONTENT_DELIVERY_NO_INDEX_KINDS)[number]
>;

/**
 * Optional Open Graph projection, on top of the SEO one.
 *
 * Separate fields rather than a flag, because the two audiences differ: a
 * `<title>` competes in a search result and an `og:title` competes in a chat
 * preview, and an author who wants them identical simply names the same field
 * twice.
 *
 * The image is a card the API draws from the title and description, or with
 * `generateImage: false` the record's `imageField` cover itself. See
 * `apps/web/content/docs/content-engine/seo.mdx#social-images`.
 */
export interface ContentDeliveryOpenGraphConfig<
  TTitle extends string = string,
  TDescription extends string = string,
> {
  descriptionField?: TDescription;
  /**
   * Draw a social card (1200 × 630 PNG) for `og:image`. Defaults to `true`.
   * `false` uses the `imageField` image itself instead, and no image when the
   * record has none. The API's `ogImage.enabled: false` turns cards off for
   * every content type.
   */
  generateImage?: boolean;
  /**
   * A shared, single `field.file()` in `publicApi.fields`: with
   * `generateImage: false`, the `og:image` itself. Generated cards ignore it.
   * Only a public image counts: a file that is private, restricted by an access
   * rule or not a GIF, JPEG, PNG or WebP is skipped.
   */
  imageField?: string;
  titleField?: TTitle;
}

/**
 * What a frontend renders in `<head>`, projected from public fields.
 *
 * Every slot is optional and every fallback is explicit. There is no "derive a
 * description from the first 160 characters of the body": a summary somebody did
 * not write is a summary nobody reviewed, and it would silently become the
 * description of every page that forgot to set one.
 */
export interface ContentDeliverySeoConfig<
  TTitle extends string = string,
  TDescription extends string = string,
  TNoIndex extends string = string,
> {
  descriptionField?: TDescription;
  /** Used when `descriptionField` resolves to `null` or an empty string. */
  fallbackDescriptionField?: TDescription;
  /** Used when `titleField` resolves to `null` or an empty string. */
  fallbackTitleField?: TTitle;
  /**
   * A **shared** boolean field that keeps one record out of the sitemap and
   * reports `robots: { index: false }`.
   *
   * Shared rather than localized on purpose: the two consumers have to agree, and
   * a per-locale value would make "is this record in the sitemap" a question with
   * one answer per language while the record has one canonical decision. A
   * localized field here is a definition-time error.
   */
  noIndexField?: TNoIndex;
  openGraph?: ContentDeliveryOpenGraphConfig<TTitle, TDescription>;
  titleField?: TTitle;
}

export interface ContentDeliverySitemapConfig {
  /** One of the seven `changefreq` values the protocol defines. */
  changeFrequency?: ContentSitemapChangeFrequency;
  /** `0` to `1` inclusive. */
  priority?: number;
}

/**
 * `x-default` for a localized content type.
 *
 * `"defaultLocale"` is the only supported mapping, and that is deliberate: an
 * `x-default` has to point at a URL that actually resolves, and the default
 * locale's canonical path is the one URL a localized record is guaranteed to have
 * whenever it is public at all. Omit the block and no `x-default` is emitted -
 * inventing a locale-less route that the engine does not serve would be worse
 * than emitting nothing.
 */
export interface ContentDeliveryHreflangConfig {
  xDefault: "defaultLocale";
}

/**
 * Opts a content type into the delivery layer: canonical URLs, slug history,
 * redirects, localized alternates, SEO projection and sitemap entries.
 *
 * `redirects: true` writes every slug that was ever publicly addressable to
 * `core_content_slug_history`, so an old URL keeps resolving after the row has
 * moved on, and unrelated content cannot inherit somebody else's incoming links.
 * It needs `editorial`, checked at compile time through `TEditorialEnabled`.
 *
 * Delivery itself requires a public API, checked at compile time by
 * `ContentDeliveryInput` and again at definition time - a content type with no
 * public API has no public URL, so there is nothing for delivery to be about.
 */
export interface ContentDeliveryConfig<
  TEditorialEnabled extends boolean = true,
  TTitle extends string = string,
  TDescription extends string = string,
  TNoIndex extends string = string,
> {
  /** Emit an `x-default` alternate. Needs `localization`. */
  hreflang?: ContentDeliveryHreflangConfig;
  /**
   * The canonical page route, with exactly one `:slug` parameter. Defaults to
   * `/{publicApi.path}/:slug`. Cannot start with `/admin` or `/api`.
   */
  path?: string;
  /**
   * Remember every slug a record was publicly reachable under and redirect
   * old URLs (308). Needs `editorial`. Defaults to `false`.
   */
  redirects?: TEditorialEnabled extends true ? boolean : false;
  /** Which public fields fill `<title>`, the description and Open Graph tags. */
  seo?: ContentDeliverySeoConfig<TTitle, TDescription, TNoIndex>;
  /** List published records in the sitemap. Needs `publication`. Off unless set. */
  sitemap?: boolean | ContentDeliverySitemapConfig;
}

export type ContentDeliveryInput<
  TPublicEnabled extends boolean = true,
  TEditorialEnabled extends boolean = true,
  TTitle extends string = string,
  TDescription extends string = string,
  TNoIndex extends string = string,
> =
  | false
  | (TPublicEnabled extends true
      ? | ContentDeliveryConfig<
            TEditorialEnabled,
            TTitle,
            TDescription,
            TNoIndex
          >
        | true
      : never);

export type ContentDeliveryEnabled<TDelivery> = ContentOptionEnabled<TDelivery>;

/** `delivery.seo` after `defineContentType` has filled in every default. */
export interface ResolvedContentDeliverySeoConfig {
  descriptionField: null | string;
  fallbackDescriptionField: null | string;
  fallbackTitleField: null | string;
  noIndexField: null | string;
  openGraph: null | {
    descriptionField: null | string;
    generateImage: boolean;
    imageField: null | string;
    titleField: null | string;
  };
  titleField: null | string;
}

/** `delivery` after `defineContentType` has filled in every default. */
export interface ResolvedContentDeliveryConfig<
  TEnabled extends boolean = boolean,
> {
  enabled: TEnabled;
  hreflang: { xDefault: "defaultLocale" | null };
  path: string;
  redirects: { enabled: boolean };
  seo: ResolvedContentDeliverySeoConfig;
  sitemap: {
    changeFrequency: ContentSitemapChangeFrequency | null;
    enabled: boolean;
    priority: null | number;
  };

  slugScope: "localized" | "none" | "shared";
}

// ---------------------------------------------------------------------------
// Editorial
// ---------------------------------------------------------------------------

export interface ContentEditorialRevisionsConfig {
  /** Newest revisions kept per record. 1-500, defaults to 50. */
  retention?: number;
}

export interface ContentEditorialPreviewConfig {
  /** How long a link stays valid. 1-1440 minutes, defaults to 15. */
  expiresInMinutes?: number;

  /**
   * The frontend page that renders a preview, relative to the site root, with
   * exactly one `{token}` placeholder, e.g. `/blog/preview/{token}`.
   */
  pathTemplate?: string;
}

/** Options for `editorial`. `true` is the same as `{}`. */
export interface ContentEditorialConfig<
  TPublicEnabled extends boolean = boolean,
  TPublication extends boolean = boolean,
> {
  /**
   * Signed, expiring links that show a draft's public projection. Needs
   * `publicApi`. Off unless set.
   */
  preview?: TPublicEnabled extends true
    ? boolean | ContentEditorialPreviewConfig
    : false;
  /** Revision history kept per record. Always on with `editorial`. */
  revisions?: ContentEditorialRevisionsConfig;
  /** Schedule a publish or unpublish for later. Needs `publication`. Defaults to `false`. */
  scheduling?: TPublication extends true ? boolean : false;
}

export type ContentEditorialInput<
  TPublicEnabled extends boolean = boolean,
  TPublication extends boolean = boolean,
> = boolean | ContentEditorialConfig<TPublicEnabled, TPublication>;

export type ContentEditorialEnabled<TEditorial> =
  ContentOptionEnabled<TEditorial>;

export type ContentPreviewEnabled<TEditorial> = TEditorial extends {
  preview: infer TPreview;
}
  ? ContentOptionEnabled<TPreview>
  : false;

export type ContentSchedulingEnabled<TEditorial> = TEditorial extends {
  scheduling: true;
}
  ? true
  : false;

/** `editorial` after `defineContentType` has filled in every default. */
export interface ResolvedContentEditorialConfig<
  TEnabled extends boolean = boolean,
  TPreview extends boolean = boolean,
  TScheduling extends boolean = boolean,
> {
  enabled: TEnabled;
  preview: {
    enabled: TPreview;
    expiresInMinutes: number;
    pathTemplate: null | string;
  };
  revisions: { retention: number };
  scheduling: { enabled: TScheduling };
}

type ContentEditorialColumns<TDefinition> = TDefinition extends {
  editorial: { enabled: true };
}
  ? { version: number }
  : Record<never, never>;

// ---------------------------------------------------------------------------
// Localization
// ---------------------------------------------------------------------------

export type ContentLocalizationFallback =
  (typeof CONTENT_LOCALIZATION_FALLBACKS)[number];

/** Options for `localization`. Enabling it requires at least one `localized: true` field. */
export interface ContentLocalizationConfig {
  /**
   * The locale code (e.g. `"en"`, `"pt-BR"`) every record is first created in.
   * Must exist in `core_languages` on the installation.
   */
  defaultLocale: string;

  /**
   * What a public read returns for a language with no translation of its own:
   * `"none"` (default) returns nothing, `"default"` serves the default locale's
   * translation and reports the served `locale` in the response.
   */
  fallback?: ContentLocalizationFallback;
}

export interface ResolvedContentLocalizationConfig<
  TEnabled extends boolean = boolean,
> {
  defaultLocale: string;
  enabled: TEnabled;
  fallback: ContentLocalizationFallback;
  /** The generated translation table's indexes, named and deduplicated. */
  translationIndexes: ResolvedContentIndex[];
  /** `<tableName>_translations`, shortened to fit Postgres' identifier limit. */
  translationTableName: string;
}

export type ContentLocalizationEnabled<TLocalization> =
  ContentOptionEnabled<TLocalization>;

/** Field names whose value lives in the translation table. */
export type ContentLocalizedFieldName<TDefinition> = LocalizedFieldKeys<
  ContentFieldsOf<TDefinition>
> &
  string;

/** Field names whose value lives on the base table. */
export type ContentSharedFieldName<TDefinition> = SharedFieldKeys<
  ContentFieldsOf<TDefinition>
> &
  string;

export type ContentLocalizedValues<TDefinition> = CreateValuesOf<
  ContentFieldsOf<TDefinition>,
  keyof ContentFieldsOf<TDefinition> &
    LocalizedFieldKeys<ContentFieldsOf<TDefinition>>
>;

/** The shared half of a create payload - everything on the base table. */
export type ContentSharedValues<TDefinition> = CreateValuesOf<
  ContentFieldsOf<TDefinition>,
  keyof ContentFieldsOf<TDefinition> &
    SharedFieldKeys<ContentFieldsOf<TDefinition>>
>;

/** Every localized field optional, and never empty - see `schemas.translation`. */
export type ContentLocalizedUpdateValues<TDefinition> = Prettify<
  Partial<ContentLocalizedValues<TDefinition>>
>;

export type ContentTranslationPublicationColumns<TDefinition> =
  TDefinition extends { publication: { enabled: true } }
    ? {
        /** First published, in this language. Never rewritten by a republish. */
        publishedAt: Date | null;
        status: ContentPublicationStatus;
      }
    : Record<never, never>;

/** One translation row, as the service and the generated routes return it. */
export type ContentTranslationRow<TDefinition> = Prettify<
  ContentTranslationPublicationColumns<TDefinition> & {
    createdAt: Date;
    itemId: ContentIdOf<TDefinition>;
    languageId: number;
    /** The canonical `core_languages.code`, never the caller's casing. */
    locale: string;
    updatedAt: Date;
    values: ContentLocalizedValues<TDefinition>;
    version: number;
  }
>;

export type ContentTranslationMeta<TDefinition = AnyContentTypeDefinition> =
  Prettify<
    ContentTranslationPublicationColumns<TDefinition> & {
      createdAt: Date;
      itemId: ContentIdOf<TDefinition>;
      languageId: number;
      locale: string;
      updatedAt: Date;
      version: number;
    }
  >;

// ---------------------------------------------------------------------------
// Definition
// ---------------------------------------------------------------------------

export type SearchableContentTypeDefinition = AnyContentTypeDefinition & {
  search: { enabled: true };
};

export type PublicContentTypeDefinition = AnyContentTypeDefinition & {
  publicApi: { enabled: true };
};

export type EditorialContentTypeDefinition = AnyContentTypeDefinition & {
  editorial: { enabled: true };
};

export type PreviewableContentTypeDefinition = EditorialContentTypeDefinition &
  PublicContentTypeDefinition & {
    editorial: { preview: { enabled: true } };
  };

/** A content type whose publication can be scheduled. */
export type SchedulableContentTypeDefinition =
  EditorialContentTypeDefinition & {
    editorial: { scheduling: { enabled: true } };
    publication: { enabled: true };
  };

export type DeliverableContentTypeDefinition = PublicContentTypeDefinition & {
  delivery: { enabled: true };
};

export type LocalizedContentTypeDefinition = AnyContentTypeDefinition & {
  localization: { enabled: true };
};

export type HideableContentTypeDefinition = AnyContentTypeDefinition & {
  publication: { enabled: true };
  visibility: { enabled: true };
};

export type DuplicableContentTypeDefinition = AnyContentTypeDefinition & {
  duplication: { enabled: true };
};

export interface ResolvedContentAdvancedConfig {
  /** One generated junction table per to-many relation field. */
  junctions: ContentRelationJunction[];

  leaves: ContentLeafColumn[];
  /** One generated child table per repeatable field. */
  repeatables: ContentRepeatableTable[];
}

/**
 * The side tables of `historicalAttribution` and `attachmentBindings`. Each is
 * `null` when no field opted in, and no table is generated then.
 */
export interface ResolvedContentProvenanceConfig {
  attributions: null | {
    /** User fields with `historicalAttribution: true`. */
    fields: string[];
    primaryKeyName: string;
    tableName: string;
  };
  fileBindings: null | {
    /** Rich-text fields with `attachmentBindings: true`. */
    fields: string[];
    fileIndexName: string;
    itemIndexName: string;
    /** Unique key of a localized field's bindings. */
    localeKeyName: string;
    /** Unique key of a shared field's bindings. */
    sharedKeyName: string;
    tableName: string;
    translationForeignKeyName: string;
  };
}

/** One group leaf: its canonical path and the column it is stored in. */
export interface ContentLeafColumn {
  /** `seoTitle` - the generated column, in the same camelCase every other one uses. */
  columnName: string;
  /** The owning group's name. */
  group: string;
  /** The leaf's own name inside the group. */
  leaf: string;
  /** Whether the owning group is `localized: true`. */
  localized: boolean;
  /** `seo.title`. */
  path: string;
}

/**
 * How the Content Engine records a content type's writes in the central audit
 * log. Present and on by default; `audit: false` turns it off.
 */
export interface ContentAuditInput<TFieldName extends string = string> {
  /**
   * Fields whose changes are never named or diffed in an audit entry -
   * counters, cached totals, anything that changes on every write. The write
   * itself is still recorded. Sensitive fields need no entry: they are always
   * redacted.
   */
  excludeFields?: readonly TFieldName[];
  /**
   * Record which fields changed (and, without `editorial`, their bounded
   * before/after values). Defaults to `true`; `false` records the operation
   * only.
   */
  trackChanges?: boolean;
}

/** {@link ContentAuditInput} with every default applied. */
export interface ResolvedContentAuditConfig {
  enabled: boolean;
  excludeFields: string[];
  trackChanges: boolean;
}

/**
 * A **resolved** content type, as returned by `defineContentType()`.
 *
 * Every option is normalised (`enabled` flags, defaults filled in) and the
 * generic parameters carry what was enabled, so services, routes and inferred
 * row types (`ContentSelect`, `ContentPublicSelect`, ...) can tell at compile
 * time which columns and capabilities exist. Not meant to be written by hand.
 */
export interface ContentTypeDefinition<
  TId extends string = string,
  TFields = ContentFieldMap,
  TPublication extends boolean = boolean,
  TPublicField extends string = string,
  TPublicEnabled extends boolean = boolean,
  TSearchEnabled extends boolean = boolean,
  TEditorialEnabled extends boolean = boolean,
  TPreviewEnabled extends boolean = boolean,
  TSchedulingEnabled extends boolean = boolean,
  TLocalizationEnabled extends boolean = boolean,
  TDeliveryEnabled extends boolean = boolean,
  TPublicPath extends string = string,
  TVisibilityEnabled extends boolean = boolean,
  TDuplicationEnabled extends boolean = boolean,
  TIdStrategy extends ContentIdStrategy = ContentIdStrategy,
  TPublicWrite extends ResolvedContentPublicWriteConfig =
    ResolvedContentPublicWriteConfig,
  TPublicPeople extends string = string,
  TPublicListField extends string = string,
> {
  /** Role-based access rules, or the disabled default when `access` is omitted. */
  access: ResolvedContentTypeAccess;
  admin: ResolvedContentAdminConfig;
  /** Generated junction tables, child tables and the leaf-path mapping. */
  advanced: ResolvedContentAdvancedConfig;
  /** Automatic audit logging of the content type's writes. */
  audit: ResolvedContentAuditConfig;
  /** Fields readers may get machine-translated, or the disabled default. */
  autoTranslate: ResolvedContentAutoTranslateConfig;
  /** Closing records to new comments and replies, or the disabled default. */
  close: ResolvedContentCloseConfig;

  delivery: ResolvedContentDeliveryConfig<TDeliveryEnabled>;
  duplication: ResolvedContentDuplicationConfig<TDuplicationEnabled>;
  /** Editorial workflow, or the disabled default when `editorial` is omitted. */
  editorial: ResolvedContentEditorialConfig<
    TEditorialEnabled,
    TPreviewEnabled,
    TSchedulingEnabled
  >;
  fields: TFields;
  /** Record-level follows, or the disabled default when `follow` is omitted. */
  follow: ResolvedContentFollowConfig;
  id: TId;
  idStrategy: TIdStrategy;
  /** Declared indexes plus the automatic ones, deduplicated and named. */
  indexes: ResolvedContentIndex[];
  liveEditing: { enabled: boolean };
  /**
   * Per-language content, or the disabled default when `localization` is
   * omitted.
   */
  localization: ResolvedContentLocalizationConfig<TLocalizationEnabled>;
  /** Moving records between containers or categories, or the disabled default. */
  move: ResolvedContentMoveConfig;
  /** Derived from `admin.permissionModule`, or the id without its plugin segment. */
  permissionModule: string;
  /** Side tables for historical attributions and confirmed attachments. */
  provenance: ResolvedContentProvenanceConfig;
  publicApi: ResolvedContentPublicApiConfig<
    TPublicField,
    TPublicEnabled,
    TPublicPath,
    TPublicPeople,
    TPublicListField
  >;
  publication: ResolvedContentPublicationConfig<TPublication>;
  publicWrite: TPublicWrite;
  reactions: ResolvedContentReactionsConfig;
  reports: ResolvedContentReportsConfig;
  /** Zod schemas generated from `fields`. */
  schemas: ContentSchemas<
    ContentTypeDefinition<
      TId,
      TFields,
      TPublication,
      TPublicField,
      TPublicEnabled,
      TSearchEnabled,
      TEditorialEnabled,
      TPreviewEnabled,
      TSchedulingEnabled,
      TLocalizationEnabled,
      TDeliveryEnabled,
      TPublicPath,
      TVisibilityEnabled,
      TDuplicationEnabled,
      TIdStrategy,
      TPublicWrite,
      TPublicPeople,
      TPublicListField
    >
  >;
  /** Search synchronization, or the disabled default when `search` is omitted. */
  search: ResolvedContentSearchConfig<TSearchEnabled>;
  tableName: string;
  /** Topic tags from the shared vocabulary, or the disabled default. */
  tags: ResolvedContentTagsConfig;
  /** Replies answering replies under one root, or the disabled default. */
  thread: ResolvedContentThreadConfig;
  /** View counting, or the disabled default when `views` is omitted. */
  views: ResolvedContentViewsConfig;
  visibility: ResolvedContentVisibilityConfig<TVisibilityEnabled>;
}

/** Use in constraints where the concrete field map does not matter. */
export type AnyContentTypeDefinition = ContentTypeDefinition;

export type ContentFieldsOf<TDefinition> = TDefinition extends {
  fields: infer TFields;
}
  ? TDefinition extends { idStrategy: infer TStrategy }
    ? [TStrategy] extends ["serial"]
      ? TFields
      : string extends keyof TFields
        ? TFields
        : TStrategy extends ContentIdStrategy
          ? ContentBindSelfRelations<TFields, TStrategy>
          : TFields
    : TFields
  : never;

type ContentBindSelfRelations<TFields, TStrategy extends ContentIdStrategy> = {
  [K in keyof TFields]: TFields[K] extends ContentRelationField<
    infer TRequired,
    infer TNullable,
    infer TMultiple,
    infer TOrdered,
    true,
    ContentIdStrategy,
    infer TContainer
  >
    ? ContentRelationField<
        TRequired,
        TNullable,
        TMultiple,
        TOrdered,
        true,
        TStrategy,
        TContainer
      >
    : TFields[K];
};

/**
 * One base-table row as the admin service returns it: every shared column
 * field, the system columns, and the columns enabled options add (`status`,
 * `publishedAt`, `version`, `hiddenAt`, ...).
 *
 * Localized values live in translation rows, and to-many relations and
 * repeatables in {@link ContentAdvancedValues}, so neither is here.
 */
export type ContentSelect<TDefinition> = Prettify<
  ContentEditorialColumns<TDefinition> &
    ContentPublicationColumns<TDefinition> &
    ContentVisibilityColumns<TDefinition> & {
      [K in ColumnFieldKeys<ContentFieldsOf<TDefinition>>]: ContentFieldValue<
        ContentFieldsOf<TDefinition>[K]
      >;
    } & { createdAt: Date; id: ContentIdOf<TDefinition>; updatedAt: Date }
>;

/** A single record's admin read: {@link ContentSelect} plus its to-many relations and repeatables. */
export type ContentDetail<TDefinition> = Prettify<
  ContentAdvancedValues<TDefinition> & ContentSelect<TDefinition>
>;

/** The base-table half of a create payload. See {@link ContentSharedValues}. */
export type ContentCreateInput<TDefinition> = ContentSharedValues<TDefinition>;

/** A partial update of the base-table (shared) fields. Every property is optional. */
export type ContentUpdateInput<TDefinition> = Prettify<{
  [K in SharedFieldKeys<ContentFieldsOf<TDefinition>>]?: ContentFieldPatch<
    ContentFieldsOf<TDefinition>[K]
  >;
}>;

export type ContentFieldName<TDefinition> = keyof ContentFieldsOf<TDefinition> &
  string;

type FieldNamesOfKind<TDefinition, TKind extends ContentFieldKind> = string &
  {
    [
      K in ScalarColumnFieldKeys<ContentFieldsOf<TDefinition>>
    ]: ContentFieldsOf<TDefinition>[K] extends {
      kind: TKind;
    }
      ? K
      : never;
  }[ScalarColumnFieldKeys<ContentFieldsOf<TDefinition>>];

export type FilterableContentFieldKind =
  (typeof CONTENT_FILTERABLE_FIELD_KINDS)[number];

export type FilterableContentFieldName<TDefinition> = FieldNamesOfKind<
  TDefinition,
  FilterableContentFieldKind
>;

/** {@link FieldNamesOfKind} over every field, shared and localized alike. */
type AnyFieldNamesOfKind<TDefinition, TKind extends ContentFieldKind> = Exclude<
  {
    [
      K in keyof ContentFieldsOf<TDefinition>
    ]: ContentFieldsOf<TDefinition>[K] extends {
      kind: TKind;
    }
      ? K
      : never;
  }[keyof ContentFieldsOf<TDefinition>],
  CollectionFieldKeys<ContentFieldsOf<TDefinition>>
> &
  string;

export type PublicFilterableContentFieldName<TDefinition> = AnyFieldNamesOfKind<
  TDefinition,
  FilterableContentFieldKind
>;

export interface ContentRelationFilter<TId = ContentId> {
  contains: TId;
}

type ContentCollectionFilters<TDefinition, TName extends PropertyKey> = {
  [K in keyof ContentFieldsOf<TDefinition> & TName]: ContentRelationFilter<
    ContentReferenceIdOf<ContentFieldsOf<TDefinition>[K]>
  >;
};

/**
 * Admin list filters: equality on filterable shared fields, `{ contains }` on
 * to-many relations, plus `status` and `visibility` when those options are on.
 */
export type ContentFilterInput<TDefinition> = Partial<
  ContentCollectionFilters<
    TDefinition,
    ContentRelationCollectionName<TDefinition>
  > &
    (TDefinition extends { publication: { enabled: true } }
      ? { status: ContentPublicationStatus }
      : Record<never, never>) &
    (TDefinition extends { visibility: { enabled: true } }
      ? { visibility: ContentVisibilityFilter }
      : Record<never, never>) & {
      [K in FilterableContentFieldName<TDefinition>]: ContentFieldInput<
        ContentFieldsOf<TDefinition>[K]
      >;
    }
>;

export type ContentOrderableFieldName<TDefinition> =
  | ContentSharedFieldName<TDefinition>
  | ContentSystemField
  | (TDefinition extends { editorial: { enabled: true } }
      ? ContentEditorialField
      : never)
  | (TDefinition extends { publication: { enabled: true } }
      ? ContentPublicationField
      : never);

/** Fields with a picker - the only ones `service.options` can enumerate. */
export type ContentReferenceFieldName<TDefinition> = FieldNamesOfKind<
  TDefinition,
  "relation" | "user"
>;

// ---------------------------------------------------------------------------
// Public projection
// ---------------------------------------------------------------------------

export interface ContentPublicRelation<TId = number> {
  id: TId;
}

/** The exposed field names of one content type, read off its resolved config. */
export type ContentPublicFieldName<TDefinition> = TDefinition extends {
  publicApi: { fields: (infer TField extends string)[] };
}
  ? TField
  : never;

type ContentPublicValue<TFields, TName extends string, TId> = TName extends "id"
  ? TId
  : TName extends "createdAt" | "updatedAt"
    ? Date
    : TName extends "closedAt" | "publishedAt"
      ? Date | null
      : TName extends keyof TFields
        ? // A file crosses as the normalised descriptor rather than as the
          // `core_files.id` the column holds: an identifier is useless to an
          // anonymous reader, who has no route to resolve it through, and the
          // descriptor is already the allowlisted shape - no key, no uploader,
          // no metadata bag. A gallery is the same answer, once per entry, in
          // the stored order.
          TFields[TName] extends { kind: "file"; multiple: true }
          ? ContentFileDescriptor[]
          : TFields[TName] extends { kind: "file" }
            ? TFields[TName] extends { nullable: true }
              ? ContentFileDescriptor | null
              : ContentFileDescriptor
            : TFields[TName] extends { kind: "relation"; multiple: true }
              ? ContentRelationIdOf<TFields[TName]>[]
              : TFields[TName] extends { kind: "relation" }
                ? TFields[TName] extends { nullable: true }
                  ? ContentPublicRelation<
                      ContentRelationIdOf<TFields[TName]>
                    > | null
                  : ContentPublicRelation<ContentRelationIdOf<TFields[TName]>>
                : ContentFieldValue<TFields[TName]>
        : never;

/** The dotted paths in an allowlist, grouped by the field they belong to. */
type PublicPathOwner<TName> = TName extends `${infer TOwner}.${string}`
  ? TOwner
  : never;

type PublicPathLeaf<
  TName,
  TOwner extends string,
> = TName extends `${TOwner}.${infer TLeaf}` ? TLeaf : never;

/** The names in an allowlist that are plain fields rather than leaf paths. */
type PublicFlatName<TName> = TName extends `${string}.${string}`
  ? never
  : TName;

/**
 * The nested half of a public response: one key per group or repeatable that
 * has at least one exposed leaf, holding **only** the leaves that were exposed.
 *
 * Leaf-level privacy falls straight out of this: `seo.indexable` is absent from
 * the type and absent from the generated `SELECT`, however many other `seo.*`
 * paths the allowlist names.
 */
type ContentPublicNested<TFields, TName extends string> = {
  [TOwner in keyof TFields & PublicPathOwner<TName>]: TFields[TOwner] extends {
    fields: infer TInner;
    kind: "repeatable";
  }
    ? Prettify<
        {
          [
            TLeaf in keyof TInner & PublicPathLeaf<TName, string & TOwner>
          ]: ContentFieldValue<TInner[TLeaf]>;
        } & { id: number }
      >[]
    : TFields[TOwner] extends { fields: infer TInner; kind: "group" }
      ? ApplyNullable<
          Prettify<{
            [
              TLeaf in keyof TInner & PublicPathLeaf<TName, string & TOwner>
            ]: ContentFieldValue<TInner[TLeaf]>;
          }>,
          TFields[TOwner]
        >
      : never;
};

/**
 * One public row: exactly the allowlisted fields, and not one key more.
 *
 * A field the content type declares but `publicApi.fields` does not name is
 * absent from this type *and* absent from the generated `SELECT`, so it never
 * leaves Postgres. Adding a field to the content type does not add it here.
 */
export type ContentPublicSelect<TDefinition> = ContentPublicProjectionOf<
  TDefinition,
  ContentPublicFieldName<TDefinition>
>;

/** One public row carrying the exposed fields named by `TName`. */
type ContentPublicProjectionOf<TDefinition, TName extends string> = Prettify<
  ContentPublicAttributionColumns<TDefinition> &
    ContentPublicLocaleColumn<TDefinition> &
    ContentPublicNested<ContentFieldsOf<TDefinition>, TName> &
    ContentPublicPeopleColumns<TDefinition> &
    ContentTagReadValues<TDefinition> & {
      [K in PublicFlatName<TName>]: ContentPublicValue<
        ContentFieldsOf<TDefinition>,
        K,
        ContentIdOf<TDefinition>
      >;
    }
>;

/**
 * The fields a public list row carries: `publicApi.listFields` when the
 * content type sets it, every exposed field otherwise.
 */
export type ContentPublicListFieldName<TDefinition> = TDefinition extends {
  publicApi: { listFields?: (infer TName extends string)[] };
}
  ? string extends TName
    ? ContentPublicFieldName<TDefinition>
    : TName
  : ContentPublicFieldName<TDefinition>;

/** The `publicApi.people` names of one content type, read off its resolved config. */
export type ContentPublicPeopleName<TDefinition> = TDefinition extends {
  publicApi: { people: (infer TName extends string)[] };
}
  ? string extends TName
    ? never
    : TName
  : never;

/**
 * What `defineContentType` records for `publicApi.people`. No people at all is
 * `string`, the same as {@link AnyContentTypeDefinition}, so a definition
 * without people stays comparable with the erased one; it publishes nothing
 * because {@link ContentPublicPeopleName} reads `string` as "none".
 */
/**
 * What `defineContentType` records for `publicApi.listFields`. No list fields
 * is `string`, which {@link ContentPublicListFieldName} reads as "every exposed
 * field".
 */
export type ContentPublicListFieldsResolved<TListField extends string> = [
  TListField,
] extends [never]
  ? string
  : TListField;

export type ContentPublicPeopleResolved<TPeople extends string> = [
  TPeople,
] extends [never]
  ? string
  : TPeople;

/**
 * One {@link ContentPublicPerson} per to-one `publicApi.people` entry, and an
 * ordered list of them per to-many one.
 */
type ContentPublicPeopleColumns<TDefinition> = {
  [
    K in ContentPublicPeopleName<TDefinition>
  ]: K extends keyof ContentFieldsOf<TDefinition>
    ? ContentFieldsOf<TDefinition>[K] extends { multiple: true }
      ? ContentPublicPerson[]
      : ContentPublicPerson | null
    : ContentPublicPerson | null;
};

/**
 * `<field>Attribution` beside each `publicApi.people` field that has
 * `historicalAttribution: true`. `null` while the record has an account, and
 * for a record nobody described.
 */
type ContentPublicAttributionColumns<TDefinition> = {
  [
    K in ContentPublicPeopleName<TDefinition> as K extends keyof ContentFieldsOf<TDefinition>
      ? ContentFieldsOf<TDefinition>[K] extends { historicalAttribution: true }
        ? `${K}Attribution`
        : never
      : never
  ]: ContentPublicAttribution | null;
};

/**
 * The language a public row is actually in, on a localized content type.
 *
 * Not always the language that was asked for: with `fallback: "default"` a locale
 * with no translation of its own is served the default one, and a reader that
 * cannot tell the difference cannot render `hreflang`, a language switcher or a
 * "not translated yet" notice. So the served locale is part of the response
 * rather than something inferred from the URL.
 *
 * `defineContentType` reserves the name: a localized content type with a public
 * API may not expose a field called `locale`.
 */
type ContentPublicLocaleColumn<TDefinition> = TDefinition extends {
  localization: { enabled: true };
}
  ? { locale: string }
  : Record<never, never>;

/**
 * A row in a public list: the detail projection narrowed to
 * `publicApi.listFields` when the content type sets it. `people` and, on a
 * localized content type, `locale` are always included.
 */
export type ContentPublicListRow<TDefinition> = ContentPublicProjectionOf<
  TDefinition,
  ContentPublicListFieldName<TDefinition>
>;

/**
 * Equality filters the public service accepts.
 *
 * Exposed *and* filterable - a private field can never be filtered on, which is
 * what stops a filter being used to probe a column the response omits. Like the
 * admin equivalent this is one step wider than the runtime: the configured
 * `publicApi.filterableFields` array is not recoverable as a type, so the
 * narrower check is the runtime allowlist.
 */
export type ContentPublicFilterInput<TDefinition> = Partial<
  ContentCollectionFilters<
    TDefinition,
    ContentPublicFieldName<TDefinition> &
      ContentRelationCollectionName<TDefinition>
  > & {
    [
      K in ContentPublicFieldName<TDefinition> &
        PublicFilterableContentFieldName<TDefinition>
    ]: ContentFieldInput<ContentFieldsOf<TDefinition>[K]>;
  }
>;

/**
 * Columns the public list may be ordered by.
 *
 * Flat names only. A leaf path is a column and could in principle be ordered by,
 * but a repeatable leaf and a to-many relation are not, and one union that
 * accepts all three would put two of them past the compiler and into a runtime
 * allowlist error.
 */
export type ContentPublicOrderableFieldName<TDefinition> =
  | "publishedAt"
  | PublicFlatName<ContentPublicFieldName<TDefinition>>;

export type PublicWritableContentTypeDefinition = PublicContentTypeDefinition &
  (
    | { publicWrite: { create: { enabled: true } } }
    | { publicWrite: { update: { enabled: true } } }
  );

export type ContentPublicCreateFieldName<TDefinition> = TDefinition extends {
  publicWrite: {
    create: { enabled: true; fields: (infer TField extends string)[] };
  };
}
  ? TField
  : never;

export type ContentPublicUpdateFieldName<TDefinition> = TDefinition extends {
  publicWrite: {
    update: { enabled: true; fields: (infer TField extends string)[] };
  };
}
  ? TField
  : never;

/** The `values` a visitor may send to the public create route: only `publicWrite.create.fields`. */
export type ContentPublicCreateInput<TDefinition> =
  ContentTagValues<TDefinition> &
    CreateValuesOf<
      ContentFieldsOf<TDefinition>,
      ContentPublicCreateFieldName<TDefinition> &
        keyof ContentFieldsOf<TDefinition>
    >;

/** The `values` a visitor may send to the public update route: only `publicWrite.update.fields`. */
export type ContentPublicUpdateInput<TDefinition> =
  ContentTagValues<TDefinition> &
    Prettify<{
      [
        K in ContentPublicUpdateFieldName<TDefinition> &
          keyof ContentFieldsOf<TDefinition>
      ]?: ContentFieldPatch<ContentFieldsOf<TDefinition>[K]>;
    }>;

export interface ContentPublicCreateBody<TDefinition> {
  values: ContentPublicCreateInput<TDefinition>;
}

/** Public update body. With `editorial`, `expectedVersion` guards against overwriting a newer edit. */
export type ContentPublicUpdateBody<TDefinition> = Prettify<
  (TDefinition extends { editorial: { enabled: true } }
    ? { expectedVersion: number }
    : Record<never, never>) & {
    values: ContentPublicUpdateInput<TDefinition>;
  }
>;

/** What the public write routes return to the record's author. */
export type ContentPublicWriteRecord<TDefinition> = Prettify<
  ContentEditorialColumns<TDefinition> & {
    /**
     * The record's moderation state as its author sees it: a pending or a
     * rejected submission, or `null` when nothing is waiting.
     */
    approval: ContentApprovalState | null;
    id: ContentIdOf<TDefinition>;
    publishedAt: Date | null;
    slug: null | string;
    status: ContentPublicationStatus;
    values: ContentTagReadValues<TDefinition> &
      Prettify<{
        [
          K in (
            | ContentPublicCreateFieldName<TDefinition>
            | ContentPublicUpdateFieldName<TDefinition>
          ) &
            keyof ContentFieldsOf<TDefinition>
        ]: ContentFieldValue<ContentFieldsOf<TDefinition>[K]>;
      }>;
  }
>;
