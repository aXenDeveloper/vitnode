import type { BlockAllowedSpec } from "../blocks/types";
import type {
  AnyContentContainerDefinition,
  ContentContainerColorField,
  ContentContainerIconField,
} from "./containers/types";
import type {
  AnyContentTypeDefinition,
  ContentBlocksField,
  ContentBooleanField,
  ContentContainerField,
  ContentDateTimeField,
  ContentEnumField,
  ContentFieldAiAssist,
  ContentFieldVisibleWhen,
  ContentFileField,
  ContentGroupField,
  ContentNumberField,
  ContentOnDelete,
  ContentRelationField,
  ContentRelationTarget,
  ContentRepeatableField,
  ContentRichTextField,
  ContentRichTextUploads,
  ContentSlugField,
  ContentSlugRequired,
  ContentTextareaField,
  ContentTextField,
  ContentUserField,
} from "./types";

import { CONTENT_CONTAINER_ICON_DEFAULT_MAX_BYTES } from "./containers/icon";
import { ContentEngineError } from "./errors";
import { computed } from "./field-policy";
import {
  assertContentFileMaxBytes,
  normalizeContentFileExtensions,
  normalizeContentFileMimeTypes,
} from "./file-rules";

interface SharedArgs<
  TRequired extends boolean = false,
  TNullable extends boolean = false,
> {
  /** Help text shown as-is under a group or repeatable field in the AdminCP form. */
  description?: string;
  /**
   * The column accepts `NULL` and `null` is a valid value. Defaults to `false`
   * (`true` for a single `field.file()` / `field.user()`).
   */
  nullable?: TNullable;
  /**
   * The value must be present in a create payload. Defaults to `false`; the
   * inferred create input type makes the property optional accordingly.
   */
  required?: TRequired;
  /**
   * Shows the field in the AdminCP form only while another field has a value,
   * like a setting that only matters when a switch above it is on. The value
   * is kept while hidden.
   *
   * @example `visibleWhen: { field: "polls", equals: true }`
   */
  visibleWhen?: ContentFieldVisibleWhen;
}

const shared = <TRequired extends boolean, TNullable extends boolean>(
  args: SharedArgs<TRequired, TNullable>,
): { nullable: TNullable; required: TRequired } => ({
  nullable: (args.nullable ?? false) as TNullable,
  required: (args.required ?? false) as TRequired,
});

const localizedOf = <TLocalized extends boolean>(
  args: LocalizableArgs<TLocalized>,
): TLocalized => (args.localized ?? false) as TLocalized;

interface LocalizableArgs<TLocalized extends boolean = false> {
  /**
   * Store one value per language in the generated translation table instead of
   * one shared value on the base table. Needs the content type's
   * `localization: { defaultLocale }`. Defaults to `false`.
   */
  localized?: TLocalized;
}

const text = <
  TRequired extends boolean = false,
  TNullable extends boolean = false,
  TDefault extends string | undefined = undefined,
  TLocalized extends boolean = false,
>(
  args: LocalizableArgs<TLocalized> &
    SharedArgs<TRequired, TNullable> & {
      /** Lets an AI action suggest a value from other fields in the AdminCP. */
      ai?: ContentFieldAiAssist;
      /** Column default, used when a create payload leaves the field out. */
      defaultValue?: TDefault;
      /**
       * `varchar` length and validation limit. The column defaults to 255;
       * nothing is validated unless set.
       */
      maxLength?: number;
      minLength?: number;
      /** Adds a unique index on the column. */
      unique?: boolean;
    } = {},
): ContentTextField<TRequired, TNullable, TDefault, TLocalized> => ({
  ...args,
  ...shared(args),
  defaultValue: args.defaultValue as TDefault,
  kind: "text",
  localized: localizedOf(args),
});

const textarea = <
  TRequired extends boolean = false,
  TNullable extends boolean = false,
  TDefault extends string | undefined = undefined,
  TLocalized extends boolean = false,
>(
  args: LocalizableArgs<TLocalized> &
    SharedArgs<TRequired, TNullable> & {
      /** Lets an AI action suggest a value from other fields in the AdminCP. */
      ai?: ContentFieldAiAssist;
      /** Column default, used when a create payload leaves the field out. */
      defaultValue?: TDefault;
      /** Validation limit for the stored `text`. Unlimited when omitted. */
      maxLength?: number;
      minLength?: number;
    } = {},
): ContentTextareaField<TRequired, TNullable, TDefault, TLocalized> => ({
  ...args,
  ...shared(args),
  defaultValue: args.defaultValue as TDefault,
  kind: "textarea",
  localized: localizedOf(args),
});

const richText = <
  TRequired extends boolean = false,
  TNullable extends boolean = false,
  TLocalized extends boolean = false,
>(
  args: LocalizableArgs<TLocalized> &
    SharedArgs<TRequired, TNullable> & {
      /**
       * Lets server code confirm that a private file belongs to this field of
       * one record, even though somebody else uploaded it or the uploader's
       * account is gone. Generates `<tableName>_file_bindings`; export it from
       * `src/database` as `model.provenanceTables.fileBindings`. Only
       * `bindContentAttachment()` writes it - never a form or an API payload.
       * Defaults to `false`.
       */
      attachmentBindings?: boolean;
      /** Largest serialised document accepted, in bytes. Defaults to 1 MiB. */
      maxBytes?: number;
      /**
       * `@mentions` in this field notify the mentioned members once the record
       * is public and they can read it. On by default; `false` turns it off -
       * pass `mentions={false}` to the field's `AutoFormEditor` too, so the
       * `@` popup doesn't open.
       */
      mentions?: boolean;
      /**
       * Lets the AdminCP editor accept dropped, pasted and inserted images,
       * stored in `core_files`. Needs the staff permission `files:can_upload`.
       * Pass `{ videos: true }` to also accept MP4/WebM videos, played in
       * place, and `{ files: true }` for PDF, Word, PowerPoint and ZIP
       * attachments.
       *
       * @example
       * body: field.richText({ uploads: { videos: true } }),
       */
      uploads?: boolean | ContentRichTextUploads;
    } = {},
): ContentRichTextField<TRequired, TNullable, TLocalized> => ({
  ...args,
  ...shared(args),
  kind: "richText",
  localized: localizedOf(args),
});

const number = <
  TRequired extends boolean = false,
  TNullable extends boolean = false,
  TDefault extends number | undefined = undefined,
>(
  args: SharedArgs<TRequired, TNullable> & {
    defaultValue?: TDefault;
    /** `true` stores an `integer` and rejects fractions; `false` stores `double precision`. */
    integer: boolean;
    max?: number;
    min?: number;
  },
): ContentNumberField<TRequired, TNullable, TDefault> => ({
  ...args,
  ...shared(args),
  defaultValue: args.defaultValue as TDefault,
  kind: "number",
});

const boolean = <
  TRequired extends boolean = false,
  TNullable extends boolean = false,
  TDefault extends boolean | undefined = undefined,
>(
  args: SharedArgs<TRequired, TNullable> & { defaultValue?: TDefault } = {},
): ContentBooleanField<TRequired, TNullable, TDefault> => ({
  ...args,
  ...shared(args),
  defaultValue: args.defaultValue as TDefault,
  kind: "boolean",
});

const enumField = <
  const TValues extends readonly [string, ...string[]],
  TRequired extends boolean = false,
  TNullable extends boolean = false,
  TDefault extends TValues[number] | undefined = undefined,
>(
  args: SharedArgs<TRequired, TNullable> & {
    defaultValue?: TDefault;
    /** AdminCP control only - storage is always `varchar`. */
    display?: "radio" | "select";
    /** `varchar` length. Defaults to 64. */
    length?: number;
    /** The allowed values, inferred as a literal union. */
    values: TValues;
  },
): ContentEnumField<TValues, TRequired, TNullable, TDefault> => ({
  ...args,
  ...shared(args),
  defaultValue: args.defaultValue as TDefault,
  kind: "enum",
});

const slug = <
  TSource extends string | undefined = undefined,
  TLocalized extends boolean = false,
  TGenerated extends boolean = false,
>(
  args: LocalizableArgs<TLocalized> & {
    description?: string;
    /** A random token minted on create. Mutually exclusive with `source`. */
    generated?: TGenerated;
    /**
     * Prefix the slug with the record's id, e.g. `42-hello-world`. Two records
     * can then share a title, and a link keeps working after the title part
     * changes: the delivery resolver redirects any `42-...` to the current
     * slug. Needs a `serial` or `bigint` `idStrategy` and a `maxLength` that
     * fits the largest id, its `-` and one character (12 for `serial`, 21 for
     * `bigint`); not with `generated`.
     */
    idPrefix?: boolean;
    /** `varchar` length and the truncation point. Defaults to 160. */
    maxLength?: number;
    /**
     * A text field the server derives the slug from when none is sent. Without
     * `source` or `generated`, the slug is required in the create payload.
     */
    source?: TSource;
  } = {},
): ContentSlugField<TSource, TLocalized, TGenerated> => {
  const generated = (args.generated ?? false) as TGenerated;

  return {
    ...args,
    generated,
    kind: "slug",
    localized: localizedOf(args),
    nullable: false,
    required: (args.source === undefined && !generated) as ContentSlugRequired<
      TSource,
      TGenerated
    >,
    source: args.source as TSource,
  };
};

const dateTime = <
  TRequired extends boolean = false,
  TNullable extends boolean = false,
  TDefaultNow extends boolean = false,
>(
  args: SharedArgs<TRequired, TNullable> & {
    /** Defaults the column to the insert time, which makes it optional on create. */
    defaultNow?: TDefaultNow;
  } = {},
): ContentDateTimeField<TRequired, TNullable, TDefaultNow> => ({
  ...args,
  ...shared(args),
  defaultNow: (args.defaultNow ?? false) as TDefaultNow,
  kind: "dateTime",
});

const file = <
  TRequired extends boolean = false,
  TMultiple extends boolean = false,
  // After `TMultiple` so its default can read it: a gallery has no column to be
  // null.
  TNullable extends boolean = TMultiple extends true ? false : true,
  TOrdered extends boolean = TMultiple,
>(
  args: SharedArgs<TRequired, TNullable> & {
    /** Accepted extensions such as `".png"`, normalised to lowercase. Any when omitted. */
    allowedExtensions?: readonly string[];
    /** Accepted media types, normalised to lowercase. Any when omitted. */
    allowedMimeTypes?: readonly string[];
    /** The most files to accept. `multiple: true` only. */
    max?: number;
    /** Largest accepted upload, in bytes. Required, finite and greater than zero. */
    maxBytes: number;
    /** The fewest files to accept. `multiple: true` only. */
    min?: number;
    /** Several files, stored in a generated junction table. Defaults to `false`. */
    multiple?: TMultiple;
    /** Keep the files in the order they were given. Defaults to `multiple`. */
    ordered?: TOrdered;
  },
): ContentFileField<TRequired, TNullable, TMultiple, TOrdered> => {
  // Destructured because `args` accepts readonly lists while the descriptor
  // stores the normalised mutable copy.
  const { allowedExtensions, allowedMimeTypes, maxBytes, ...rest } = args;
  const multiple = (args.multiple ?? false) as TMultiple;

  return {
    ...rest,
    nullable: (args.nullable ?? !multiple) as TNullable,
    required: (args.required ?? false) as TRequired,
    ...(allowedExtensions
      ? { allowedExtensions: normalizeContentFileExtensions(allowedExtensions) }
      : {}),
    ...(allowedMimeTypes
      ? { allowedMimeTypes: normalizeContentFileMimeTypes(allowedMimeTypes) }
      : {}),
    kind: "file",
    maxBytes: assertContentFileMaxBytes(maxBytes),
    // The assertions keep the inferred literal: `?? false` alone widens to
    // `boolean` and every `multiple extends true` resolves to the single
    // branch.
    multiple,
    ordered: (args.ordered ?? multiple) as TOrdered,
  };
};

/** Keeps the `true` a caller wrote, so a result type can read the opt-in. */
type HistoricalAttributionFlag<THistorical extends boolean> =
  THistorical extends true ? { historicalAttribution: true } : unknown;

const user = <
  TRequired extends boolean = false,
  TMultiple extends boolean = false,
  // After `TMultiple` so its default can read it: a to-many field has no column
  // to be null.
  TNullable extends boolean = TMultiple extends true ? false : true,
  TOrdered extends boolean = false,
  THistorical extends boolean = false,
>(
  args: SharedArgs<TRequired, TNullable> & {
    /**
     * Lets server code say who wrote a record that has no account: a guest's
     * name, or that the author was deleted, anonymous or unknown. For content
     * that predates the site. Needs a single, optional and nullable field, and
     * reserves the name `<field>Attribution`. Generates
     * `<tableName>_attributions`; export it from `src/database` as
     * `model.provenanceTables.attributions`. Only
     * `setContentHistoricalAttribution()` writes it - never a form or an API
     * payload - and it never grants anybody ownership. Defaults to `false`.
     */
    historicalAttribution?: THistorical;
    /** The fewest people to accept. `multiple: true` only. */
    min?: number;
    /** Several people, stored in a generated junction table. Defaults to `false`. */
    multiple?: TMultiple;
    /**
     * What happens when the referenced account is deleted. Defaults to
     * `cascade` for `multiple`, `set null` for a nullable field, and `restrict`
     * otherwise.
     */
    onDelete?: ContentOnDelete;
    /** Keep the people in the order they were given. Defaults to `false`. */
    ordered?: TOrdered;
  } = {},
): ContentUserField<TRequired, TNullable, TMultiple, TOrdered> &
  HistoricalAttributionFlag<THistorical> => {
  const multiple = (args.multiple ?? false) as TMultiple;
  const nullable = (args.nullable ?? !multiple) as TNullable;
  // `cascade` is the to-many analogue of `set null`: the reference is a row, so
  // forgetting a deleted person's authorship means deleting it.
  const onDeleteDefault = multiple
    ? "cascade"
    : nullable
      ? "set null"
      : "restrict";

  return {
    ...args,
    nullable,
    required: (args.required ?? false) as TRequired,
    kind: "user",
    // Keeps the inferred literal - see `file` above.
    multiple,
    onDelete: args.onDelete ?? onDeleteDefault,
    ordered: (args.ordered ?? false) as TOrdered,
  } as ContentUserField<TRequired, TNullable, TMultiple, TOrdered> &
    HistoricalAttributionFlag<THistorical>;
};

export const unboundSelfTarget = (): AnyContentTypeDefinition => {
  throw new ContentEngineError(
    "A `self: true` relation was read before `defineContentType` bound it. Build the field inside a `defineContentType` call.",
  );
};

const relation = <
  TRequired extends boolean = false,
  TNullable extends boolean = false,
  TMultiple extends boolean = false,
  TOrdered extends boolean = false,
  TSelf extends boolean = false,
  TTarget extends ContentRelationTarget = ContentRelationTarget<"serial">,
  TContainer extends boolean = false,
>(
  args: SharedArgs<TRequired, TNullable> & {
    /**
     * The record lives in the related record's container - a reply sits in its
     * topic's forum. To-one, required and never `self`.
     */
    container?: TContainer;
    /** The fewest related records to accept. `multiple: true` only. */
    min?: number;
    /** Several records, stored in a generated junction table. Defaults to `false`. */
    multiple?: TMultiple;
    /** What happens when the referenced record is deleted. Defaults to `restrict`. */
    onDelete?: ContentOnDelete;
    /** Keep the related records in the order they were given. Defaults to `false`. */
    ordered?: TOrdered;
    /** The target is this content type. Mutually exclusive with `target`. */
    self?: TSelf;
    /**
     * The related content type, behind a thunk so two content types can
     * reference each other without a circular import.
     */
    target?: () => TTarget;
  },
): ContentRelationField<
  TRequired,
  TNullable,
  TMultiple,
  TOrdered,
  TSelf,
  TSelf extends true ? "serial" : TTarget["idStrategy"],
  TContainer
> => ({
  ...args,
  ...shared(args),
  container: (args.container ?? false) as TContainer,
  kind: "relation",
  // Keeps the inferred literal - see `file` above.
  multiple: (args.multiple ?? false) as TMultiple,
  onDelete: args.onDelete ?? "restrict",
  ordered: (args.ordered ?? false) as TOrdered,
  self: (args.self ?? false) as TSelf,
  target: (args.target ?? unboundSelfTarget) as () => ContentRelationTarget<
    TSelf extends true ? "serial" : TTarget["idStrategy"]
  >,
});

const group = <
  const TFields extends Record<string, { kind: string }>,
  TRequired extends boolean = false,
  TNullable extends boolean = false,
  TLocalized extends boolean = false,
>(
  args: LocalizableArgs<TLocalized> &
    SharedArgs<TRequired, TNullable> & {
      /** Scalar leaves only, stored as columns addressed by `group.leaf` paths. */
      fields: TFields;
    },
): ContentGroupField<TFields, TRequired, TNullable, TLocalized> => ({
  ...args,
  ...shared(args),
  kind: "group",
  localized: localizedOf(args),
});

const repeatable = <const TFields extends Record<string, { kind: string }>>(
  args: {
    description?: string;
    /** Scalar leaves only, stored as columns of a generated child table. */
    fields: TFields;
    /** Upper bound on child rows. Defaults to 100. */
    max?: number;
    /** Lower bound on child rows. Defaults to none. */
    min?: number;
  } & { localized?: never },
): ContentRepeatableField<TFields> => ({
  ...args,
  kind: "repeatable",
  nullable: false,
  required: false,
});

const blocks = <
  const TAllowed extends BlockAllowedSpec = "*",
  TLocalized extends boolean = false,
>(
  args: LocalizableArgs<TLocalized> & {
    /** Which block types the zone accepts. Defaults to `"*"`, every registered block. */
    allowed?: TAllowed;
    description?: string;
    /** The most blocks the zone stores. Defaults to 200. */
    max?: number;
    /** The fewest blocks the zone must hold. */
    min?: number;
  } = {},
): ContentBlocksField<TAllowed, TLocalized> => ({
  ...args,
  allowed: (args.allowed ?? "*") as TAllowed,
  kind: "blocks",
  localized: localizedOf(args),
  nullable: false,
  required: false,
});

const container = <
  const TDefinition extends AnyContentContainerDefinition,
  TRequired extends boolean = false,
>(args: {
  /** The container definition from `defineContentContainer()`. */
  definition: TDefinition;
  description?: string;
  /** Every record must belong to a container. Nullable when `false` (the default). */
  required?: TRequired;
}): ContentContainerField<TRequired, TDefinition> => {
  const required = (args.required ?? false) as TRequired;

  return {
    ...args,
    kind: "container",
    nullable: !required as TRequired extends true ? false : true,
    required,
  };
};

const icon = <
  TRequired extends boolean = false,
  TNullable extends boolean = false,
>(
  args: SharedArgs<TRequired, TNullable> & {
    /** The largest image an AdminCP upload accepts, in bytes. Defaults to 1 MB. */
    maxBytes?: number;
  } = {},
): ContentContainerIconField<TRequired, TNullable> => {
  if (args.maxBytes !== undefined) {
    assertContentFileMaxBytes(args.maxBytes);
  }

  return {
    ...args,
    ...shared(args),
    kind: "icon",
    localized: false,
    maxBytes: args.maxBytes ?? CONTENT_CONTAINER_ICON_DEFAULT_MAX_BYTES,
  };
};

const color = <
  TRequired extends boolean = false,
  TNullable extends boolean = false,
>(
  args: SharedArgs<TRequired, TNullable> = {},
): ContentContainerColorField<TRequired, TNullable> => ({
  ...args,
  ...shared(args),
  kind: "color",
  localized: false,
});

/**
 * Field builders for the `fields` map of `defineContentType()`.
 *
 * Each builder returns a plain descriptor object. Its literal options
 * (`required`, `nullable`, `localized`, `multiple`, ...) drive the inferred
 * create, update, select and public types; `defineContentType` validates the
 * combination at runtime and generates the columns, schemas and AdminCP inputs.
 * Universal: safe to import in browser and server code.
 *
 * @example
 * ```ts
 * import { defineContentType, field } from "@vitnode/core/content";
 *
 * export const noteContentType = defineContentType({
 *   id: "notes.note",
 *   tableName: "notes_notes",
 *   fields: {
 *     title: field.text({ required: true, maxLength: 120 }),
 *     slug: field.slug({ source: "title" }),
 *     body: field.richText({ required: true }),
 *     authorId: field.user(),
 *   },
 * });
 * ```
 */
export const field = {
  /** Derive a value on a policy projection. Never accepted in a write. */
  computed,
  /** Amount in integer minor units with an uppercase three-letter currency. */
  money: () =>
    group({
      required: true,
      fields: {
        amount: number({
          required: true,
          integer: true,
          min: -2147483648,
          max: 2147483647,
        }),
        currency: {
          ...text({ required: true, maxLength: 3 }),
          format: "currency" as const,
        },
      },
    }),
  /** Non-negative whole seconds. */
  duration: () =>
    number({ required: true, integer: true, min: 0, max: 2147483647 }),
  /** UTC instants. Send both endpoints on every edit. */
  dateRange: () => ({
    ...group({
      required: true,
      fields: {
        start: dateTime({ required: true }),
        end: dateTime({ required: true }),
      },
    }),
    dateRange: true as const,
  }),
  /** Coordinates in degrees and a human-readable label. */
  location: () =>
    group({
      required: true,
      fields: {
        label: text({ required: true, minLength: 1, maxLength: 255 }),
        latitude: number({ required: true, integer: false, min: -90, max: 90 }),
        longitude: number({
          required: true,
          integer: false,
          min: -180,
          max: 180,
        }),
      },
    }),
  /** An HTTP or HTTPS URL without embedded credentials. */
  url: () => ({
    ...text({ required: true, maxLength: 2048 }),
    format: "url" as const,
  }),
  /** A single email address. */
  email: () => ({
    ...text({ required: true, maxLength: 254 }),
    format: "email" as const,
  }),
  /** A phone number in international E.164 notation. */
  phone: () => ({
    ...text({ required: true, maxLength: 16 }),
    format: "phone" as const,
  }),
  /** A semantic version, including optional prerelease and build metadata. */
  version: () => ({
    ...text({ required: true, maxLength: 128 }),
    format: "version" as const,
  }),
  /** A role id. Verify existence and assignment rights in the owning plugin. */
  role: () =>
    number({ required: true, integer: true, min: 1, max: 2147483647 }),
  /** A value from 0 to 100 inclusive. */
  percentage: () =>
    number({ required: true, integer: false, min: 0, max: 100 }),
  /** Ordered parameter rows with unique keys. */
  keyValue: ({ max = 50 }: { max?: number } = {}) => ({
    ...repeatable({
      max,
      fields: {
        key: text({ required: true, minLength: 1, maxLength: 128 }),
        value: text({ required: true, maxLength: 2048 }),
      },
    }),
    uniqueKeys: true as const,
  }),
  /** Multiline source text. Render it as escaped text. */
  code: ({ maxLength = 65536 }: { maxLength?: number } = {}) =>
    textarea({ required: true, maxLength }),
  /** A zone of nested blocks (widgets), stored as one JSONB document. Never required or nullable. */
  blocks,
  /** A `boolean` column. */
  boolean,
  /**
   * A container's color, picked from the AdminCP palette or typed as hex,
   * `rgb()`, `hsl()` or `oklch()`. Containers only - stored normalized; read it
   * with `parseContentContainerColor()`.
   */
  color,
  /**
   * A container's icon: an emoji, a Phosphor icon or an image uploaded in the
   * AdminCP. Containers only - stored as `emoji:…`, `icon:…` or `image:<url>`.
   */
  icon,
  /**
   * Ordered links to allowlisted content types, including optional plugins.
   * Keep these leaves private and expand through the reader's public services.
   */
  contentReference: <const T extends readonly [string, ...string[]]>(args: {
    types: T;
    max?: number;
    min?: number;
    multiple?: boolean;
  }) => {
    if (
      (args.max ?? 10) > 500 ||
      !args.types.length ||
      new Set(args.types).size !== args.types.length ||
      args.types.some(type => !type.trim() || type.length > 128)
    ) {
      throw new TypeError(
        "Provide unique content type ids of 1–128 characters.",
      );
    }

    return {
      ...repeatable({
        fields: {
          targetType: enumField({
            values: args.types,
            length: 128,
            required: true,
          }),
          targetKey: text({ required: true, minLength: 1, maxLength: 36 }),
        },
        max: args.multiple === false ? 1 : (args.max ?? 10),
        min: args.min,
      }),
      contentReference: true as const,
    };
  },
  /** The content container (e.g. a forum board) a record belongs to. At most one per content type. */
  container,
  /** A `timestamp` column, read as a `Date`. */
  dateTime,
  /** One of a fixed list of string values, stored as `varchar`. */
  enum: enumField,
  /**
   * One uploaded file, or several with `multiple: true`. Stored as a
   * `core_files` reference; public reads return a file descriptor, never the id.
   * Nullable by default for a single file.
   */
  file,
  /** A named set of scalar leaves stored as columns on the same row (e.g. `seo.title`). */
  group,
  /** A numeric column. `integer` is required so the storage type is always explicit. */
  number,
  /**
   * A reference to another content type's record (`target`) or to this one
   * (`self: true`). To-one is a foreign-key column; `multiple: true` uses a
   * generated junction table.
   */
  relation,
  /** An ordered list of rows of scalar leaves, stored in a generated child table. Cannot be localized. */
  repeatable,
  /** A rich-text document stored as `jsonb`, validated and size-limited on write. */
  richText,
  /**
   * A URL-safe identifier, unique per table (or per language when localized).
   * Derived from `source`, minted with `generated: true`, or sent explicitly.
   */
  slug,
  /** A single-line string stored as `varchar`. */
  text,
  /** A multi-line plain-text string stored as `text`. */
  textarea,
  /**
   * A reference to a user account. Nullable by default for a single user, so a
   * deleted account clears the reference instead of blocking the delete.
   */
  user,
  /** Alias of {@link field.blocks}. */
  widgets: blocks,
};
