import { z } from "zod";

import type { ContentIdOf, ContentIdStrategy } from "./ids";
import type {
  AnyContentTypeDefinition,
  ContentCreateInput,
  ContentFieldDescriptor,
  ContentFieldMap,
  ContentLocalizedUpdateValues,
  ContentLocalizedValues,
  ContentPublicCreateBody,
  ContentPublicCreateInput,
  ContentPublicListRow,
  ContentPublicSelect,
  ContentPublicUpdateBody,
  ContentPublicUpdateInput,
  ContentPublicWriteRecord,
  ContentSelect,
  ContentUpdateInput,
  ResolvedContentAdminConfig,
  ResolvedContentAdvancedConfig,
  ResolvedContentLocalizationConfig,
  ResolvedContentPublicApiConfig,
  ResolvedContentPublicWriteConfig,
  ResolvedContentTagsConfig,
} from "./types";

import { zodBlockInstances, zodContentNode } from "../blocks/validate";
import {
  contentAdvancedDisabled,
  contentFileCollectionMax,
  contentRepeatableMax,
  contentRepeatableMin,
} from "./advanced";
import { zodContentApprovalState } from "./approvals/schema";
import {
  contentAttributionKey,
  hasHistoricalAttribution,
} from "./attribution-key";
import {
  CONTENT_EDITORIAL_FIELDS,
  CONTENT_LOCALE_MAX_LENGTH,
  CONTENT_PUBLIC_ALWAYS_ORDERABLE,
  CONTENT_PUBLICATION_FIELDS,
  CONTENT_PUBLICATION_STATUSES,
  CONTENT_RELATION_COLLECTION_MAX,
  CONTENT_SLUG_DEFAULT_LENGTH,
  CONTENT_SYSTEM_FIELDS,
  CONTENT_VISIBILITY_FILTERS,
  isFilterableFieldKind,
} from "./const";
import { DISABLED_PUBLIC_WRITE } from "./define-public-write";
import { contentTextFormats, isOrderedDateRange } from "./field-formats";
import { zodContentFileDescriptor } from "./files";
import { CONTENT_SERIAL_MAX, contentIdSchema, parseContentId } from "./ids";
import {
  contentLocalizationDisabled,
  partitionContentFields,
} from "./localization";
import {
  contentInnerFields,
  isContentReferenceCollection,
  splitContentFieldPath,
} from "./paths";
import { zodContentPublicAttribution } from "./public-attribution";
import { zodContentPublicPerson } from "./public-person";
import {
  createRichTextDocumentSchema,
  RICH_TEXT_ABSOLUTE_MAX_BYTES,
} from "./rich-text/document";
import { CONTENT_TAG_LIMITS } from "./tags/normalize";
import { zodContentTagIds, zodContentTagSummary } from "./tags/schema";

/** What a content type without `publicApi` carries: nothing exposed at all. */
const DISABLED_PUBLIC_API: ResolvedContentPublicApiConfig = {
  defaultOrder: "desc",
  defaultOrderBy: CONTENT_PUBLIC_ALWAYS_ORDERABLE,
  enabled: false,
  fields: [],
  filterableFields: [],
  orderableFields: [],
  path: "",
  people: [],
  searchableFields: [],
  slugField: "",
};

type ContentIdParamSchemaOf<TDefinition> = [ContentIdOf<TDefinition>] extends [
  number,
]
  ? z.ZodCoercedNumber
  : z.ZodType<ContentIdOf<TDefinition>>;

export interface ContentTranslationSchemas<
  TDefinition = AnyContentTypeDefinition,
> {
  /** Localized values for a new translation. Strict; requiredness per field. */
  create: z.ZodType<ContentLocalizedValues<TDefinition>>;
  /** `{ values }` - the create request body. */
  createEnvelope: z.ZodType<{ values: ContentLocalizedValues<TDefinition> }>;
  /** The same shape as a plain `ZodObject`, so routes can compose it. */
  createObject: z.ZodObject<z.ZodRawShape>;
  /**
   * The form shape for one locale: a plain `ZodObject` with no `z.date()`, so
   * `AutoForm` can run `z.toJSONSchema` on it.
   */
  form: z.ZodObject<z.ZodRawShape>;
  /** Path parameters for a translation route: the item, then the locale. */
  params: z.ZodObject<{
    id: ContentIdParamSchemaOf<TDefinition>;
    locale: z.ZodString;
  }>;
  /** One translation as it comes back: metadata plus `values`. */
  select: z.ZodObject<z.ZodRawShape>;
  /** One translation without its values - what the list route returns. */
  selectMeta: z.ZodObject<z.ZodRawShape>;
  /** Localized values for an existing translation. Every key optional, never empty. */
  update: z.ZodType<ContentLocalizedUpdateValues<TDefinition>>;
  /** `{ expectedVersion, values }` - the update and delete request body. */
  updateEnvelope: z.ZodType<{
    expectedVersion: number;
    values: ContentLocalizedUpdateValues<TDefinition>;
  }>;
  /** `{ expectedVersion }` - the delete request body. */
  versionEnvelope: z.ZodType<{ expectedVersion: number }>;
}

export interface ContentPublicWriteSchemas<
  TDefinition = AnyContentTypeDefinition,
> {
  create: z.ZodType<ContentPublicCreateInput<TDefinition>>;
  createBody: z.ZodType<ContentPublicCreateBody<TDefinition>>;
  record: z.ZodType<ContentPublicWriteRecord<TDefinition>>;
  update: z.ZodType<ContentPublicUpdateInput<TDefinition>>;
  updateBody: z.ZodType<ContentPublicUpdateBody<TDefinition>>;
}

export interface ContentSchemas<TDefinition = AnyContentTypeDefinition> {
  advancedSelect: z.ZodObject<z.ZodRawShape>;

  create: z.ZodType<ContentCreateInput<TDefinition>>;
  /**
   * Query-string filters, restricted to filterable fields. Non-strict: it is
   * parsed against the whole query string, so unrecognised keys are ignored.
   */
  filters: z.ZodObject<z.ZodRawShape>;

  form: z.ZodObject<z.ZodRawShape>;
  /** `orderBy` allowlist plus direction. */
  order: z.ZodObject<z.ZodRawShape>;
  /** Path parameters for the detail/update/delete routes. */
  params: z.ZodObject<{ id: ContentIdParamSchemaOf<TDefinition> }>;
  /**
   * Equality filters the public list route accepts, one per
   * `publicApi.filterableFields`. Empty when public exposure is off.
   */
  publicFilters: z.ZodObject<z.ZodRawShape>;
  /**
   * One public list row - `publicApi.listFields`, or every exposed field when
   * it is not set.
   */
  publicListSelect: z.ZodType<ContentPublicListRow<TDefinition>>;
  /** The same shape, left as a `ZodObject` so routes can compose it. */
  publicListSelectObject: z.ZodObject<z.ZodRawShape>;
  /** `orderBy` allowlist for the public list route, plus direction. */
  publicOrder: z.ZodObject<z.ZodRawShape>;
  /** Path parameters for the public detail route. */
  publicParams: z.ZodObject<{ slug: z.ZodString }>;
  /** The public response projection - exactly `publicApi.fields`. */
  publicSelect: z.ZodType<ContentPublicSelect<TDefinition>>;
  /** The same shape, left as a `ZodObject` so routes can compose it. */
  publicSelectObject: z.ZodObject<z.ZodRawShape>;
  publicWrite: ContentPublicWriteSchemas<TDefinition>;
  /** API response shape. */
  select: z.ZodType<ContentSelect<TDefinition>>;
  /**
   * The same shape as `select`, but left as a `ZodObject` so the generated
   * routes can `.extend(...)` it with the joined relation labels.
   */
  selectObject: z.ZodObject<z.ZodRawShape>;

  translation: ContentTranslationSchemas<TDefinition> | null;
  /** Request body for update. Every field optional, but never empty. */
  update: z.ZodType<ContentUpdateInput<TDefinition>>;

  updateEnvelope: z.ZodType<{
    expectedVersion: number;
    values: ContentUpdateInput<TDefinition>;
  }>;
}

const textSchema = (fieldValue: {
  maxLength?: number;
  minLength?: number;
}): z.ZodString => {
  let schema = z.string();
  if (fieldValue.minLength !== undefined) {
    schema = schema.min(fieldValue.minLength);
  }
  if (fieldValue.maxLength !== undefined) {
    schema = schema.max(fieldValue.maxLength);
  }

  return schema;
};

const numberSchema = (fieldValue: {
  integer: boolean;
  max?: number;
  min?: number;
}): z.ZodNumber => {
  let schema = fieldValue.integer ? z.number().int() : z.number();
  if (fieldValue.min !== undefined) schema = schema.min(fieldValue.min);
  if (fieldValue.max !== undefined) schema = schema.max(fieldValue.max);

  return schema;
};

const positiveInteger = z.number().int().positive();

const recordIdSchema = (strategy: ContentIdStrategy): z.ZodType =>
  strategy === "serial" ? positiveInteger : contentIdSchema(strategy);

const recordIdOutputSchema = (strategy: ContentIdStrategy): z.ZodType =>
  strategy === "serial" ? z.number() : z.string();

const relationStrategyNow = (
  fieldValue: ContentFieldDescriptor,
  owner: ContentIdStrategy,
): ContentIdStrategy | null => {
  if (fieldValue.kind !== "relation") return "serial";
  if (fieldValue.self) return owner;

  try {
    return (
      (fieldValue.target() as undefined | { idStrategy?: ContentIdStrategy })
        ?.idStrategy ?? null
    );
  } catch {
    return null;
  }
};

const relationStrategyLater = (
  fieldValue: ContentFieldDescriptor,
): ContentIdStrategy =>
  fieldValue.kind === "relation" ? fieldValue.target().idStrategy : "serial";

const relationIdSchema = (
  fieldValue: ContentFieldDescriptor,
  owner: ContentIdStrategy,
  build: (strategy: ContentIdStrategy) => z.ZodType = recordIdSchema,
): z.ZodType => {
  const strategy = relationStrategyNow(fieldValue, owner);

  return strategy === null
    ? z.lazy(() => build(relationStrategyLater(fieldValue)))
    : build(strategy);
};

const blocksSelectSchema = (): z.ZodType => z.array(zodContentNode);

const blocksInputSchema = (fieldValue: ContentFieldDescriptor): z.ZodType =>
  zodBlockInstances(
    fieldValue.kind === "blocks"
      ? {
          allowed: fieldValue.allowed,
          max: fieldValue.max,
          min: fieldValue.min,
        }
      : { allowed: "*" },
  );

/** The value as it leaves the API. */
const baseSelectSchema = (
  fieldValue: ContentFieldDescriptor,
  owner: ContentIdStrategy = "serial",
): z.ZodType => {
  switch (fieldValue.kind) {
    case "blocks":
      return blocksSelectSchema();
    case "boolean":
      return z.boolean();
    case "container":
      return positiveInteger;
    case "dateTime":
      return z.date();
    case "enum":
      return z.enum(fieldValue.values);
    // The stored `core_files.id`, or a gallery's list of them. Admin surfaces
    // resolve the descriptors beside the row (`files`); the public projection
    // replaces them.
    case "file":
      return fieldValue.multiple ? z.array(positiveInteger) : positiveInteger;
    case "group": {
      const inner = contentInnerFields(fieldValue);

      return z.object(
        Object.fromEntries(
          Object.entries(inner).map(([leaf, leafValue]) => [
            leaf,
            applyNullable(baseSelectSchema(leafValue), leafValue),
          ]),
        ),
      );
    }
    case "number":
      return numberSchema(fieldValue);
    case "relation":
      return fieldValue.multiple
        ? z.array(relationIdSchema(fieldValue, owner))
        : relationIdSchema(fieldValue, owner);
    case "repeatable": {
      const inner = contentInnerFields(fieldValue);

      return z.array(
        z.object({
          id: positiveInteger,
          ...Object.fromEntries(
            Object.entries(inner).map(([leaf, leafValue]) => [
              leaf,
              applyNullable(baseSelectSchema(leafValue), leafValue),
            ]),
          ),
        }),
      );
    }
    case "richText":
      return createRichTextDocumentSchema({
        maxBytes: RICH_TEXT_ABSOLUTE_MAX_BYTES,
      });
    case "slug":
      // Never empty: a value that normalises to nothing is rejected.
      return textSchema({
        maxLength: fieldValue.maxLength ?? CONTENT_SLUG_DEFAULT_LENGTH,
        minLength: 1,
      });
    case "text":
    case "textarea":
      return textSchema(fieldValue);
    case "user":
      return fieldValue.multiple ? z.array(positiveInteger) : positiveInteger;
  }
};

/** The value as it arrives from a client. `dateTime` is an ISO 8601 string. */
const baseInputSchema = (
  fieldValue: ContentFieldDescriptor,
  owner: ContentIdStrategy = "serial",
): z.ZodType => {
  if (fieldValue.kind === "text" && fieldValue.format)
    return contentTextFormats[fieldValue.format];
  if (fieldValue.kind === "dateTime") return z.iso.datetime();
  if (fieldValue.kind === "richText") {
    return createRichTextDocumentSchema({
      maxBytes: fieldValue.maxBytes,
      required: fieldValue.required,
    });
  }

  return baseSelectSchema(fieldValue, owner);
};

const applyNullable = (
  schema: z.ZodType,
  fieldValue: ContentFieldDescriptor,
): z.ZodType => (fieldValue.nullable ? schema.nullable() : schema);

const applyPresence = (
  schema: z.ZodType,
  fieldValue: ContentFieldDescriptor,
): z.ZodType => {
  if (fieldValue.required) return schema;

  if (
    fieldValue.kind !== "blocks" &&
    fieldValue.kind !== "container" &&
    fieldValue.kind !== "dateTime" &&
    // A `core_files.id` names a different row on every installation.
    fieldValue.kind !== "file" &&
    fieldValue.kind !== "group" &&
    fieldValue.kind !== "relation" &&
    fieldValue.kind !== "repeatable" &&
    fieldValue.kind !== "richText" &&
    fieldValue.kind !== "slug" &&
    fieldValue.kind !== "user" &&
    fieldValue.defaultValue !== undefined
  ) {
    return schema.default(fieldValue.defaultValue);
  }

  return schema.optional();
};

const relationSetSchema = (
  fieldValue: ContentFieldDescriptor,
  owner: ContentIdStrategy,
): z.ZodType => {
  const min = (fieldValue as { min?: number }).min;
  // A file collection has its own, much lower ceiling: every entry pins a
  // stored object against deletion.
  const max =
    fieldValue.kind === "file"
      ? contentFileCollectionMax(fieldValue)
      : CONTENT_RELATION_COLLECTION_MAX;
  let schema = z
    .array(
      fieldValue.kind === "relation"
        ? relationIdSchema(fieldValue, owner)
        : positiveInteger,
    )
    .max(max);
  if (min !== undefined) schema = schema.min(min);

  return schema.refine(value => new Set(value).size === value.length, {
    message:
      fieldValue.kind === "file"
        ? "The same file cannot appear twice in one field."
        : "Relation targets must be distinct.",
  });
};

const repeatableRowSchema = (fieldValue: ContentFieldDescriptor): z.ZodType => {
  const inner = contentInnerFields(fieldValue);
  const names = Object.keys(inner);

  return z.strictObject({
    id: positiveInteger.optional(),
    ...leafInputShape(inner, names),
  });
};

const repeatableSchema = (fieldValue: ContentFieldDescriptor): z.ZodType =>
  z
    .array(repeatableRowSchema(fieldValue))
    .superRefine((rows, ctx) => {
      if (fieldValue.kind !== "repeatable" || !fieldValue.uniqueKeys) return;
      const seen = new Set<string>();
      rows.forEach((value, i) => {
        const key = (value as { key: string }).key.trim();
        if (!key || seen.has(key)) {
          ctx.addIssue({
            code: "custom",
            message: "Provide a unique non-empty key.",
            path: [i, "key"],
          });
        }
        seen.add(key);
      });
    })
    .min(contentRepeatableMin(fieldValue))
    .max(contentRepeatableMax(fieldValue))
    .superRefine((rows, ctx) => {
      if (fieldValue.kind !== "repeatable" || !fieldValue.contentReference)
        return;
      const seen = new Set<string>();
      rows.forEach((value, i) => {
        const { targetKey, targetType } = value as {
          targetKey: string;
          targetType: string;
        };
        const key = JSON.stringify([targetType, targetKey]);
        if (
          seen.has(key) ||
          (parseContentId("bigint", targetKey) === null &&
            parseContentId("uuid", targetKey) === null)
        ) {
          ctx.addIssue({
            code: "custom",
            message:
              "Use a unique reference with a positive decimal id or lowercase UUID.",
            path: [i, "targetKey"],
          });
        }
        seen.add(key);
      });
    });

/** The leaf half of {@link inputShape}, with no advanced kind to consider. */
const leafInputShape = (
  fields: ContentFieldMap,
  names: readonly string[],
): z.ZodRawShape =>
  Object.fromEntries(
    names.map(name => {
      const fieldValue = fields[name];

      return [
        name,
        applyPresence(
          applyNullable(baseInputSchema(fieldValue), fieldValue),
          fieldValue,
        ),
      ];
    }),
  );

const groupInputSchema = (fieldValue: ContentFieldDescriptor): z.ZodType => {
  const inner = contentInnerFields(fieldValue);
  const object = z.strictObject(leafInputShape(inner, Object.keys(inner)));
  if (fieldValue.kind === "group" && fieldValue.dateRange) {
    return object.refine(isOrderedDateRange, {
      message: "The end must be at or after the start.",
      path: ["end"],
    });
  }

  return applyPresence(applyNullable(object, fieldValue), fieldValue);
};

const groupPatchSchema = (fieldValue: ContentFieldDescriptor): z.ZodType => {
  if (fieldValue.kind === "group" && fieldValue.dateRange)
    return groupInputSchema(fieldValue).optional();
  const inner = contentInnerFields(fieldValue);
  const names = Object.keys(inner);
  const object = z
    .strictObject(
      Object.fromEntries(
        names.map(name => [
          name,
          applyNullable(baseInputSchema(inner[name]), inner[name]).optional(),
        ]),
      ),
    )
    .refine(value => Object.keys(value).length > 0, {
      message: "Provide at least one leaf to update, or send null.",
    });

  return applyNullable(object, fieldValue).optional();
};

const inputShape = (
  fields: ContentFieldMap,
  names: readonly string[],
  owner: ContentIdStrategy = "serial",
): z.ZodRawShape =>
  Object.fromEntries(
    names.map(name => {
      const fieldValue = fields[name];

      if (fieldValue.kind === "blocks") {
        return [name, blocksInputSchema(fieldValue).prefault([])];
      }
      if (fieldValue.kind === "group") {
        return [name, groupInputSchema(fieldValue)];
      }
      if (fieldValue.kind === "repeatable") {
        // Defaulted: a create that says nothing about `faq` means no entries.
        const rows = repeatableSchema(fieldValue);
        return [
          name,
          fieldValue.contentReference && fieldValue.min
            ? rows
            : rows.default([]),
        ];
      }
      if (isContentReferenceCollection(fieldValue)) {
        return [name, relationSetSchema(fieldValue, owner).default([])];
      }

      return [
        name,
        applyPresence(
          applyNullable(baseInputSchema(fieldValue, owner), fieldValue),
          fieldValue,
        ),
      ];
    }),
  );

export const contentFieldValuesObject = (
  fields: ContentFieldMap,
): z.ZodObject<z.ZodRawShape> =>
  z.strictObject(inputShape(fields, Object.keys(fields)));

const updateShape = (
  fields: ContentFieldMap,
  names: readonly string[],
  owner: ContentIdStrategy = "serial",
): z.ZodRawShape =>
  Object.fromEntries(
    names.map(name => {
      const fieldValue = fields[name];

      if (fieldValue.kind === "blocks") {
        return [name, blocksInputSchema(fieldValue).optional()];
      }
      if (fieldValue.kind === "group") {
        return [name, groupPatchSchema(fieldValue)];
      }
      if (fieldValue.kind === "repeatable") {
        return [name, repeatableSchema(fieldValue).optional()];
      }
      if (isContentReferenceCollection(fieldValue)) {
        return [name, relationSetSchema(fieldValue, owner).optional()];
      }

      return [
        name,
        applyNullable(
          baseInputSchema(fieldValue, owner),
          fieldValue,
        ).optional(),
      ];
    }),
  );

export const contentFieldPatchObject = (
  fields: ContentFieldMap,
): z.ZodObject<z.ZodRawShape> =>
  z.strictObject(updateShape(fields, Object.keys(fields)));

export const contentFieldSelectSchema = (
  fieldValue: ContentFieldDescriptor,
): z.ZodType => applyNullable(baseSelectSchema(fieldValue), fieldValue);

export const contentFieldUpdateSchema = (
  fields: ContentFieldMap,
  name: string,
): undefined | z.ZodType =>
  fields[name] === undefined
    ? undefined
    : (updateShape(fields, [name])[name] as z.ZodType);

/** A serial id from a path or query string; Postgres errors on anything else. */
const serialIdParamSchema = z.coerce
  .number()
  .int()
  .positive()
  .max(CONTENT_SERIAL_MAX);

const relationFilterIdSchema = (
  fieldValue: ContentFieldDescriptor,
  owner: ContentIdStrategy,
): z.ZodType => {
  const strategy = relationStrategyNow(fieldValue, owner);
  if (strategy === "serial") return serialIdParamSchema;

  return z.string().transform((value, ctx) => {
    const parsed = parseContentId(
      strategy ?? relationStrategyLater(fieldValue),
      value,
    );
    if (parsed === null) {
      ctx.addIssue({ code: "custom", message: "Invalid identifier." });

      return z.NEVER;
    }

    return parsed;
  });
};

const filterShape = (
  fields: ContentFieldMap,
  owner: ContentIdStrategy,
): z.ZodRawShape =>
  Object.fromEntries(
    Object.entries(fields)
      .filter(([, fieldValue]) => isFilterableFieldKind(fieldValue.kind))
      .map(([name, fieldValue]) => {
        switch (fieldValue.kind) {
          case "boolean":
            return [name, z.enum(["true", "false"]).optional()];
          case "container":
            return [name, serialIdParamSchema.optional()];
          case "enum":
            return [name, z.enum(fieldValue.values).optional()];
          case "number":
            return [name, z.coerce.number().optional()];
          case "relation":
          case "user": {
            const id =
              fieldValue.kind === "relation"
                ? relationFilterIdSchema(fieldValue, owner)
                : serialIdParamSchema;

            // Arrives from the query string as one identifier, `?categories=7`,
            // and becomes the `{ contains }` object the query builder branches
            // on, so the service cannot confuse it with an equality.
            return fieldValue.multiple
              ? [
                  name,
                  id
                    .optional()
                    .transform(value =>
                      value === undefined ? undefined : { contains: value },
                    ),
                ]
              : [name, id.optional()];
          }
          default:
            return [name, z.string().optional()];
        }
      }),
  );

const publicRelationSchema = (
  fieldValue: ContentFieldDescriptor,
  owner: ContentIdStrategy,
): z.ZodObject<z.ZodRawShape> =>
  z.object({ id: relationIdSchema(fieldValue, owner, recordIdOutputSchema) });

export const groupPublicLeafPaths = (
  names: readonly string[],
): Map<string, string[]> => {
  const owners = new Map<string, string[]>();

  for (const name of names) {
    const path = splitContentFieldPath(name);
    if (!path) continue;

    const [owner, leaf] = path;
    const leaves = owners.get(owner);
    if (leaves) {
      leaves.push(leaf);
      continue;
    }
    owners.set(owner, [leaf]);
  }

  return owners;
};

const publicContainerSchema = (
  fieldValue: ContentFieldDescriptor,
  leaves: readonly string[],
): z.ZodType => {
  const inner = contentInnerFields(fieldValue);
  const shape = Object.fromEntries(
    leaves.map(leaf => [
      leaf,
      applyNullable(baseSelectSchema(inner[leaf]), inner[leaf]),
    ]),
  );

  if (fieldValue.kind === "repeatable") {
    return z.array(z.object({ id: z.number(), ...shape }));
  }

  return applyNullable(z.object(shape), fieldValue);
};

const publicSelectShape = (
  fields: ContentFieldMap,
  publicApi: ResolvedContentPublicApiConfig,
  localization: ResolvedContentLocalizationConfig,
  owner: ContentIdStrategy,
  exposed: readonly string[] = publicApi.fields,
): z.ZodRawShape => ({
  // The language served, which a fallback can change. `defineContentType`
  // reserves the name, so it cannot shadow a declared field.
  ...(localization.enabled ? { locale: z.string() } : {}),
  ...Object.fromEntries(
    publicApi.people.map(name => {
      const fieldValue = fields[name];

      return [
        name,
        fieldValue?.kind === "user" && fieldValue.multiple
          ? z.array(zodContentPublicPerson)
          : zodContentPublicPerson.nullable(),
      ];
    }),
  ),
  ...Object.fromEntries(
    publicApi.people
      .filter(name => hasHistoricalAttribution(fields[name]))
      .map(name => [
        contentAttributionKey(name),
        zodContentPublicAttribution.nullable(),
      ]),
  ),
  ...Object.fromEntries(
    exposed
      .filter(name => splitContentFieldPath(name) === null)
      .map(name => {
        if (name === "id") return [name, recordIdOutputSchema(owner)];
        if (name === "createdAt" || name === "updatedAt") {
          return [name, z.date()];
        }
        if (name === "publishedAt" || name === "closedAt") {
          return [name, z.date().nullable()];
        }

        const fieldValue = fields[name];
        // The allowlisted descriptor - no storage key, no uploader, no metadata
        // bag - which `resolveContentPublicRowFiles` puts on the row before the
        // projector runs. A gallery is a list of them in stored order, never
        // null.
        if (fieldValue.kind === "file") {
          if (fieldValue.multiple) {
            return [name, z.array(zodContentFileDescriptor)];
          }

          return [
            name,
            fieldValue.nullable
              ? zodContentFileDescriptor.nullable()
              : zodContentFileDescriptor,
          ];
        }
        if (fieldValue.kind === "relation") {
          // A plain list: the single relation's `{ id }` wrapper only exists to
          // tell a `null` relation from a missing key, and an empty array
          // already does.
          if (fieldValue.multiple) {
            return [
              name,
              z.array(
                relationIdSchema(fieldValue, owner, recordIdOutputSchema),
              ),
            ];
          }

          const relation = publicRelationSchema(fieldValue, owner);

          return [name, fieldValue.nullable ? relation.nullable() : relation];
        }

        return [
          name,
          applyNullable(baseSelectSchema(fieldValue, owner), fieldValue),
        ];
      }),
  ),
  ...Object.fromEntries(
    [...groupPublicLeafPaths(exposed)].map(([owner, leaves]) => [
      owner,
      publicContainerSchema(fields[owner], leaves),
    ]),
  ),
});

const buildPublicWriteSchemas = <TDefinition>({
  editorial,
  fields,
  idStrategy,
  publicWrite,
  tags,
}: {
  editorial: boolean;
  fields: ContentFieldMap;
  idStrategy: ContentIdStrategy;
  publicWrite: ResolvedContentPublicWriteConfig;
  tags: ResolvedContentTagsConfig;
}): ContentPublicWriteSchemas<TDefinition> => {
  const tagsShape = contentTagsWriteShape(tags);
  const create = z.strictObject({
    ...inputShape(fields, publicWrite.create.fields, idStrategy),
    ...tagsShape,
  });
  const update = z
    .strictObject({
      ...updateShape(fields, publicWrite.update.fields, idStrategy),
      ...tagsShape,
    })
    .refine(value => Object.keys(value).length > 0, {
      message: "Provide at least one field to update.",
    });
  const readable = [
    ...new Set([...publicWrite.create.fields, ...publicWrite.update.fields]),
  ];

  const record = z.object({
    approval: zodContentApprovalState.nullable(),
    id: recordIdOutputSchema(idStrategy),
    publishedAt: z.date().nullable(),
    slug: z.string().nullable(),
    status: z.enum(CONTENT_PUBLICATION_STATUSES),
    values: z.object({
      ...Object.fromEntries(
        readable.map(name => [
          name,
          applyNullable(
            baseSelectSchema(fields[name], idStrategy),
            fields[name],
          ),
        ]),
      ),
      ...(tags.enabled ? { tags: z.array(zodContentTagSummary) } : {}),
    }),
    ...(editorial ? { version: positiveInteger } : {}),
  });

  return {
    create: create as unknown as z.ZodType<
      ContentPublicCreateInput<TDefinition>
    >,
    createBody: z.strictObject({ values: create }) as unknown as z.ZodType<
      ContentPublicCreateBody<TDefinition>
    >,
    record: record as unknown as z.ZodType<
      ContentPublicWriteRecord<TDefinition>
    >,
    update: update as unknown as z.ZodType<
      ContentPublicUpdateInput<TDefinition>
    >,
    updateBody: z.strictObject({
      ...(editorial ? { expectedVersion: positiveInteger } : {}),
      values: update,
    }) as unknown as z.ZodType<ContentPublicUpdateBody<TDefinition>>,
  };
};

/**
 * The optional `tags` key of a write payload, for a content type with `tags`.
 * Omitted from an update it keeps the record's tags; `[]` clears them.
 *
 * Bounded by the highest limit there is, not by this type's: an app can set
 * another one (`buildApiPlugin({ contentTagLimits })`), and a record may carry
 * more than a limit that was lowered. The services check the limit in force.
 */
const contentTagsWriteShape = (
  tags: ResolvedContentTagsConfig,
): z.ZodRawShape =>
  tags.enabled
    ? { tags: zodContentTagIds(CONTENT_TAG_LIMITS.maxPerItemCap).optional() }
    : {};

const idParamSchema = (strategy: ContentIdStrategy): z.ZodType =>
  strategy === "serial" ? serialIdParamSchema : contentIdSchema(strategy);

const buildTranslationSchemas = <TDefinition>({
  admin,
  idStrategy,
  localizedFields,
  localization,
  publication,
}: {
  admin: ResolvedContentAdminConfig;
  idStrategy: ContentIdStrategy;
  localization: ResolvedContentLocalizationConfig;
  localizedFields: ContentFieldMap;
  publication: boolean;
}): ContentTranslationSchemas<TDefinition> | null => {
  if (!localization.enabled) return null;

  const names = Object.keys(localizedFields);

  const create = z.strictObject(inputShape(localizedFields, names, idStrategy));
  const update = z
    .strictObject(updateShape(localizedFields, names, idStrategy))
    .refine(value => Object.keys(value).length > 0, {
      message: "Provide at least one localized field to update.",
    });

  // Read-only on the wire: only `publish` / `unpublish` move them.
  const selectMeta = z.object({
    createdAt: z.date(),
    itemId:
      idStrategy === "serial"
        ? positiveInteger
        : recordIdOutputSchema(idStrategy),
    languageId: positiveInteger,
    locale: z.string(),
    ...(publication
      ? {
          publishedAt: z.date().nullable(),
          status: z.enum(CONTENT_PUBLICATION_STATUSES),
        }
      : {}),
    updatedAt: z.date(),
    version: positiveInteger,
  });

  const values = z.object(
    Object.fromEntries(
      names.map(name => [
        name,
        applyNullable(
          baseSelectSchema(localizedFields[name], idStrategy),
          localizedFields[name],
        ),
      ]),
    ),
  );

  return {
    create: create as unknown as z.ZodType<ContentLocalizedValues<TDefinition>>,
    createEnvelope: z.strictObject({ values: create }) as unknown as z.ZodType<{
      values: ContentLocalizedValues<TDefinition>;
    }>,
    createObject: create,
    // The declared form fields, narrowed to the localized ones.
    form: z.object(
      inputShape(
        localizedFields,
        admin.form.fields.filter(name => localizedFields[name] !== undefined),
        idStrategy,
      ),
    ),
    params: z.object({
      id: idParamSchema(idStrategy),
      // Loose on purpose: an unknown locale and a malformed one answer the
      // same, and the value is a bound parameter.
      locale: z.string().min(1).max(CONTENT_LOCALE_MAX_LENGTH),
    }) as unknown as ContentTranslationSchemas<TDefinition>["params"],
    select: selectMeta.extend({ values }),
    selectMeta,
    update: update as unknown as z.ZodType<
      ContentLocalizedUpdateValues<TDefinition>
    >,
    updateEnvelope: z.strictObject({
      // Positive, so a missing value cannot coerce to `0` and pass the guard.
      expectedVersion: positiveInteger,
      values: update,
    }) as unknown as z.ZodType<{
      expectedVersion: number;
      values: ContentLocalizedUpdateValues<TDefinition>;
    }>,
    versionEnvelope: z.strictObject({ expectedVersion: positiveInteger }),
  };
};

export const buildContentSchemas = <TDefinition>({
  admin,
  advanced = contentAdvancedDisabled(),
  editorial = false,
  fields,
  idStrategy = "serial",
  localization = contentLocalizationDisabled(),
  publicApi = DISABLED_PUBLIC_API,
  publicWrite = DISABLED_PUBLIC_WRITE,
  publication = false,
  tags = { allowCreate: false, enabled: false, max: 0 },
  visibility = false,
}: {
  admin: ResolvedContentAdminConfig;
  advanced?: ResolvedContentAdvancedConfig;
  editorial?: boolean;
  /** Every declared field. Partitioned here, so no caller has to. */
  fields: ContentFieldMap;
  idStrategy?: ContentIdStrategy;
  localization?: ResolvedContentLocalizationConfig;
  publicApi?: ResolvedContentPublicApiConfig;
  publication?: boolean;
  publicWrite?: ResolvedContentPublicWriteConfig;
  tags?: ResolvedContentTagsConfig;
  visibility?: boolean;
}): ContentSchemas<TDefinition> => {
  // From here on only the shared half, which is what the base table holds.
  const { collectionFields, localizedFields, sharedFields } =
    partitionContentFields(fields);
  // A to-many relation and a repeatable are not columns: they belong in the
  // schemas a caller writes, never in the ones that describe a row.
  const writableFields: ContentFieldMap = {
    ...sharedFields,
    ...collectionFields,
  };
  const writableNames = Object.keys(writableFields);
  const fieldNames = Object.keys(sharedFields);

  // Read-only on the wire: only `service.publish` / `service.unpublish` move
  // them.
  const publicationSelectShape: z.ZodRawShape = publication
    ? {
        publishedAt: z.date().nullable(),
        status: z.enum(CONTENT_PUBLICATION_STATUSES),
      }
    : {};

  // Read-only too; a client sends it back as `expectedVersion`.
  const editorialSelectShape: z.ZodRawShape = editorial
    ? { version: positiveInteger }
    : {};

  const visibilitySelectShape: z.ZodRawShape = visibility
    ? {
        hiddenAt: z.date().nullable(),
        hiddenBy: z.number().int().nullable(),
      }
    : {};

  const selectShape: z.ZodRawShape = {
    id: recordIdOutputSchema(idStrategy),
    ...Object.fromEntries(
      fieldNames.map(name => [
        name,
        applyNullable(
          baseSelectSchema(sharedFields[name], idStrategy),
          sharedFields[name],
        ),
      ]),
    ),
    ...publicationSelectShape,
    ...editorialSelectShape,
    ...visibilitySelectShape,
    createdAt: z.date(),
    updatedAt: z.date(),
  };

  // `strictObject` blocks mass assignment: an unknown key is an error, and
  // system columns are absent from the shape.
  const tagsShape = contentTagsWriteShape(tags);
  const create = z.strictObject({
    ...inputShape(writableFields, writableNames, idStrategy),
    ...tagsShape,
  });
  const update = z
    .strictObject({
      ...updateShape(writableFields, writableNames, idStrategy),
      ...tagsShape,
    })
    .refine(value => Object.keys(value).length > 0, {
      message: "Provide at least one field to update.",
    });

  const orderable = [
    ...admin.list.orderableFields,
    ...CONTENT_SYSTEM_FIELDS,
    ...(publication ? CONTENT_PUBLICATION_FIELDS : []),
    ...(editorial ? CONTENT_EDITORIAL_FIELDS : []),
  ];
  const selectObject = z.object(selectShape);

  const publicTagsShape: z.ZodRawShape = tags.enabled
    ? { tags: z.array(zodContentTagSummary) }
    : {};
  const publicSelectObject = z.object({
    ...publicSelectShape(fields, publicApi, localization, idStrategy),
    ...publicTagsShape,
  });
  // The projection the list route's service reads, so both agree on skipped
  // fields.
  const publicListSelectObject = publicApi.listFields
    ? z.object({
        ...publicSelectShape(
          fields,
          publicApi,
          localization,
          idStrategy,
          publicApi.listFields,
        ),
        ...publicTagsShape,
      })
    : publicSelectObject;
  const publicFilterable = new Set(publicApi.filterableFields);
  // Derived from the same `filterShape`, then narrowed to the public allowlist.
  // Over every field, unlike the shared-only admin schema: the localized public
  // service evaluates a localized filter against the translation the reader is
  // served.
  const publicFilters = z.object(
    Object.fromEntries(
      Object.entries(filterShape(fields, idStrategy)).filter(([name]) =>
        publicFilterable.has(name),
      ),
    ),
  );

  return {
    // Keyed by the generated tables, so tables and schemas cannot disagree.
    advancedSelect: z.object(
      Object.fromEntries(
        [
          ...advanced.junctions.map(entry => entry.field),
          ...advanced.repeatables.map(entry => entry.field),
        ].map(name => [
          name,
          baseSelectSchema(collectionFields[name], idStrategy),
        ]),
      ),
    ),
    // The shapes are assembled in a loop, which erases their Zod types; the
    // descriptor-derived types are re-attached here.
    create: create as unknown as z.ZodType<ContentCreateInput<TDefinition>>,
    filters: z.object({
      ...filterShape(writableFields, idStrategy),
      ...(publication
        ? { status: z.enum(CONTENT_PUBLICATION_STATUSES).optional() }
        : {}),
      ...(visibility
        ? { visibility: z.enum(CONTENT_VISIBILITY_FILTERS).optional() }
        : {}),
    }),
    // The declared form fields on the base row; the translation schemas build
    // the localized half from the same list.
    form: z.object(
      inputShape(
        writableFields,
        admin.form.fields.filter(name => writableFields[name] !== undefined),
        idStrategy,
      ),
    ),
    order: z.object({
      order: z.enum(["asc", "desc"]).optional(),
      orderBy: z.enum(orderable as [string, ...string[]]).optional(),
    }),
    params: z.object({
      id: idParamSchema(idStrategy),
    }) as unknown as ContentSchemas<TDefinition>["params"],
    publicFilters,
    publicOrder: z.object({
      order: z.enum(["asc", "desc"]).optional(),
      orderBy: z
        .enum(
          (publicApi.orderableFields.length > 0
            ? publicApi.orderableFields
            : [CONTENT_PUBLIC_ALWAYS_ORDERABLE]) as [string, ...string[]],
        )
        .optional(),
    }),
    // Loose on purpose: an unknown slug and a malformed one are both a 404, and
    // the value is a bound parameter.
    publicParams: z.object({ slug: z.string().min(1) }),
    publicListSelect: publicListSelectObject as unknown as z.ZodType<
      ContentPublicListRow<TDefinition>
    >,
    publicListSelectObject,
    publicSelect: publicSelectObject as unknown as z.ZodType<
      ContentPublicSelect<TDefinition>
    >,
    publicSelectObject,
    publicWrite: buildPublicWriteSchemas<TDefinition>({
      editorial,
      fields: writableFields,
      idStrategy,
      publicWrite,
      tags,
    }),
    select: selectObject as unknown as z.ZodType<ContentSelect<TDefinition>>,
    selectObject,
    translation: buildTranslationSchemas<TDefinition>({
      admin,
      idStrategy,
      localization,
      localizedFields,
      publication,
    }),
    update: update as unknown as z.ZodType<ContentUpdateInput<TDefinition>>,
    updateEnvelope: z.strictObject({
      // Positive, so a missing value cannot coerce to `0` and pass the guard.
      expectedVersion: positiveInteger,
      values: update,
    }) as unknown as z.ZodType<{
      expectedVersion: number;
      values: ContentUpdateInput<TDefinition>;
    }>,
  };
};
