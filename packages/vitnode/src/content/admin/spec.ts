import type { ContentId, ContentIdStrategy } from "@vitnode/api/content/ids";
import type {
  AnyContentTypeDefinition,
  ContentFieldAiAssist,
  ContentFieldDescriptor,
  ContentFieldKind,
} from "@vitnode/api/content/types";

import { zodContentNode } from "@vitnode/api/blocks/validate";
import { humanizeFieldName } from "@vitnode/api/content/admin/labels";
import {
  contentFileCollectionMax,
  contentFileCollectionMin,
  contentRepeatableMax,
  contentRepeatableMin,
} from "@vitnode/api/content/advanced";
import {
  contentIdFromKey,
  contentIdKey,
  contentIdSchema,
} from "@vitnode/api/content/ids";
import {
  contentFieldPath,
  contentInnerFields,
  isContentReferenceCollection,
} from "@vitnode/api/content/paths";
import {
  isRichTextDocument,
  isRichTextEmpty,
} from "@vitnode/api/content/rich-text/document";
import {
  getLangValue,
  type MultiLangValue,
  resolveLangValue,
  upsertLangValue,
} from "@vitnode/api/lib/helpers/multi-lang";
import { z } from "zod";

export interface ContentFormFieldSpec {
  ai?: ContentFieldAiAssist;
  allowedExtensions?: string[];
  /** `file` fields only: the media types the field accepts, lowercased. */
  allowedMimeTypes?: string[];
  containerDefinitionId?: string;
  defaultValue?: boolean | null | number | string;
  description?: string;
  display?: "radio" | "select";
  fields?: ContentFormFieldSpec[];

  integer?: boolean;
  kind: ContentFieldKind;
  label: string;
  localized?: boolean;

  max?: number;
  /** `file` fields only: the largest upload the field accepts, in bytes. */
  maxBytes?: number;
  /** Upper bound on a repeatable's rows. */
  maxItems?: number;
  maxLength?: number;
  min?: number;
  /** Lower bound on a repeatable's rows. */
  minItems?: number;
  minLength?: number;
  multiple?: boolean;

  name: string;
  nullable: boolean;
  /** Enum choices, already translated. */
  options?: { label: string; value: string }[];
  /**
   * Whether a to-many field's order is the author's to choose - and therefore
   * whether the list renders reorder controls.
   */
  ordered?: boolean;
  required: boolean;
  /**
   * `slug` fields only: the text field the slug is derived from, so the form
   * can fill it in while the author types.
   */
  slugSource?: string;
  targetContentTypeId?: string;

  targetIdStrategy?: ContentIdStrategy;
  /**
   * `richText` fields only: the editor accepts image uploads, plus videos and
   * attachments when the definition turned them on.
   */
  uploads?: { files: boolean; videos: boolean };
  /**
   * `richText` fields with `uploads`: the content type the uploads belong to,
   * so one with access rules stores them privately.
   */
  uploadsFor?: string;
  /** Shown only while this sibling field has this value. */
  visibleWhen?: { equals: boolean | null | number | string; field: string };
}

export interface ContentFormSectionSpec {
  desc?: string;
  /** Field names, in order. Each one appears in exactly one section. */
  fields: string[];
  name: string;
  title: string;
}

export interface ContentFormSpec {
  contentTypeId: string;

  defaultLocale: null | string;
  editorial?: true;
  fields: ContentFormFieldSpec[];
  liveEditing?: true;

  permissionModule: string;
  pluginId: string;

  sections: ContentFormSectionSpec[];
  /** Field the toast describes a newly created row by, if there is one. */
  titleField: null | string;
}

export interface ContentColumnSpec {
  containerDefinitionId?: string;
  kind: "publication" | "system" | ContentFieldKind;
  label: string;

  localized?: boolean;
  multiple?: boolean;
  name: string;
  /** Enum value -> translated label, for badge cells. */
  options?: Record<string, string>;
  thumbnail?: string;
  title?: boolean;
}

export type ContentFieldLabeller = (
  name: string,
  fieldValue?: ContentFieldDescriptor,
) => string;

export type ContentEnumLabeller = (name: string, value: string) => string;

export type ContentSectionLabeller = (name: string) => {
  desc?: string;
  title: string;
};

const systemKinds: Record<string, "number" | "publication" | "system"> = {
  createdAt: "system",
  id: "system",
  publishedAt: "system",
  status: "publication",
  updatedAt: "system",
  version: "number",
};

/** One field descriptor, projected into the serialisable form spec. */
export const projectFormField = (
  name: string,
  fieldValue: ContentFieldDescriptor,
  labelEnum: ContentEnumLabeller,
  labelField: ContentFieldLabeller,
): ContentFormFieldSpec => {
  const base: ContentFormFieldSpec = {
    kind: fieldValue.kind,
    label: labelField(name, fieldValue),
    name,
    nullable: fieldValue.nullable,
    required: fieldValue.required,
    ...(fieldValue.localized === true ? { localized: true } : {}),
    ...(fieldValue.description === undefined
      ? {}
      : { description: fieldValue.description }),
    ...(fieldValue.visibleWhen ? { visibleWhen: fieldValue.visibleWhen } : {}),
  };

  switch (fieldValue.kind) {
    case "boolean":
      return { ...base, defaultValue: fieldValue.defaultValue };
    case "container":
      return { ...base, containerDefinitionId: fieldValue.definition.id };
    case "enum":
      return {
        ...base,
        defaultValue: fieldValue.defaultValue,
        display: fieldValue.display,
        options: fieldValue.values.map(value => ({
          label: labelEnum(name, value),
          value,
        })),
      };
    case "file":
      return {
        ...base,
        ...(fieldValue.allowedExtensions
          ? { allowedExtensions: fieldValue.allowedExtensions }
          : {}),
        ...(fieldValue.allowedMimeTypes
          ? { allowedMimeTypes: fieldValue.allowedMimeTypes }
          : {}),
        maxBytes: fieldValue.maxBytes,
        multiple: fieldValue.multiple,
        ordered: fieldValue.ordered,
        // `minItems` / `maxItems` are the same two keys a repeatable uses, so the
        // form schema has one rule for "how many of these are allowed" rather
        // than a third spelling of it. Only for a collection: one file has no
        // count, and `resolveContentAdvanced` refuses `min`/`max` without
        // `multiple: true`.
        ...(fieldValue.multiple
          ? {
              maxItems: contentFileCollectionMax(fieldValue),
              minItems: contentFileCollectionMin(fieldValue),
            }
          : {}),
      };
    case "group":
    case "repeatable":
      return {
        ...base,
        fields: Object.entries(contentInnerFields(fieldValue)).map(
          ([leaf, leafValue]) =>
            projectFormField(
              leaf,
              leafValue,
              labelEnum,
              // A leaf's label is looked up under its canonical path, so an
              // override for `seo.title` is possible without one for every
              // group that happens to have a `title`.
              (leafName, descriptor) =>
                labelField(contentFieldPath(name, leafName), descriptor),
            ),
        ),
        ...(fieldValue.kind === "repeatable"
          ? {
              maxItems: contentRepeatableMax(fieldValue),
              minItems: contentRepeatableMin(fieldValue),
            }
          : {}),
      };
    case "number":
      return {
        ...base,
        defaultValue: fieldValue.defaultValue,
        integer: fieldValue.integer,
        max: fieldValue.max,
        min: fieldValue.min,
      };
    // Both reference kinds carry the same two flags, because the form makes the
    // same two decisions from them: one picker or a list of them, and whether
    // that list has reorder controls.
    case "relation":
    case "user":
      return {
        ...base,
        // `minItems` is the same key a repeatable uses, so the form schema has
        // one rule for "how few of these are allowed" rather than two.
        ...(fieldValue.min === undefined ? {} : { minItems: fieldValue.min }),
        multiple: fieldValue.multiple,
        ordered: fieldValue.ordered,
        // The thunk is resolved here rather than carried: a spec crosses into a
        // client component, and a function cannot. Calling it is what
        // `resolveReferenceTargets` already does per request, so a circular
        // reference is as safe here as it is there.
        ...(fieldValue.kind === "relation"
          ? {
              targetContentTypeId: fieldValue.target().id,
              targetIdStrategy: fieldValue.target().idStrategy,
            }
          : {}),
      };
    case "richText":
      return fieldValue.uploads
        ? {
            ...base,
            uploads: {
              files:
                typeof fieldValue.uploads === "object" &&
                fieldValue.uploads.files === true,
              videos:
                typeof fieldValue.uploads === "object" &&
                fieldValue.uploads.videos === true,
            },
          }
        : base;
    case "slug":
      // No default and no minimum: an empty slug input means "derive it",
      // and the server is what decides whether that is possible.
      return {
        ...base,
        maxLength: fieldValue.maxLength,
        ...(fieldValue.source === undefined
          ? {}
          : { slugSource: fieldValue.source }),
      };
    case "text":
    case "textarea":
      return {
        ...base,
        ...(fieldValue.ai
          ? {
              ai: {
                action: fieldValue.ai.action,
                mode: fieldValue.ai.mode,
                sourceFields: [...fieldValue.ai.sourceFields],
              },
            }
          : {}),
        defaultValue: fieldValue.defaultValue,
        maxLength: fieldValue.maxLength,
        minLength: fieldValue.minLength,
      };
    default:
      return base;
  }
};

/** Projects a definition's form fields into the serialisable spec. */
export const buildContentFormSpec = ({
  definition,
  labelEnum,
  labelField,
  labelSection,
  pluginId,
}: {
  definition: AnyContentTypeDefinition;
  labelEnum: ContentEnumLabeller;
  labelField: ContentFieldLabeller;
  /** Optional so a caller that only needs fields - a test, a preview - can skip it. */
  labelSection?: ContentSectionLabeller;
  pluginId: string;
}): ContentFormSpec => {
  const fields = definition.fields;
  const formFieldNames = definition.admin.form.fields.filter(
    name => fields[name]?.kind !== "blocks",
  );
  const rendered = new Set(formFieldNames);

  return {
    contentTypeId: definition.id,
    defaultLocale: definition.localization.enabled
      ? definition.localization.defaultLocale
      : null,
    ...(definition.editorial.enabled ? { editorial: true as const } : {}),
    ...(definition.liveEditing.enabled ? { liveEditing: true as const } : {}),
    permissionModule: definition.permissionModule,
    pluginId,
    titleField: definition.admin.titleField,
    // One form, shared and localized fields alike, in the order they were
    // declared. Where a value is *stored* is settled by `spec.localized` on the
    // way back out - it is not a reason to split the screen in two.
    fields: formFieldNames.map(name => {
      const projected = projectFormField(
        name,
        fields[name],
        labelEnum,
        labelField,
      );

      return projected.uploads
        ? { ...projected, uploadsFor: definition.id }
        : projected;
    }),
    sections: definition.admin.form.sections.flatMap(section => {
      const sectionFields = section.fields.filter(name => rendered.has(name));
      if (sectionFields.length === 0) return [];

      // Humanised from the name when nothing translates it, which is the same
      // fallback a field label gets - a form is readable before it is localized.
      const labels = labelSection?.(section.name) ?? {
        title: humanizeFieldName(section.name),
      };

      return [
        {
          fields: sectionFields,
          name: section.name,
          title: labels.title,
          ...(labels.desc === undefined ? {} : { desc: labels.desc }),
        },
      ];
    }),
  };
};

/** The localized field names of a form spec, in declaration order. */
export const contentLocalizedFieldNames = (spec: ContentFormSpec): string[] =>
  spec.fields
    .filter(field => field.localized === true)
    .map(field => field.name);

/** Projects the list columns into the serialisable spec. */
export const buildContentColumnSpec = ({
  definition,
  labelEnum,
  labelField,
}: {
  definition: AnyContentTypeDefinition;
  labelEnum: ContentEnumLabeller;
  labelField: ContentFieldLabeller;
}): ContentColumnSpec[] => {
  const fields = definition.fields;

  return definition.admin.list.columns.map(name => {
    const fieldValue = fields[name] as ContentFieldDescriptor | undefined;

    return {
      kind: systemKinds[name] ?? fieldValue?.kind ?? "system",
      label: labelField(name, fieldValue),
      name,
      ...(fieldValue?.localized === true ? { localized: true } : {}),
      ...(fieldValue && isContentReferenceCollection(fieldValue)
        ? { multiple: true }
        : {}),
      ...(fieldValue?.kind === "container"
        ? { containerDefinitionId: fieldValue.definition.id }
        : {}),
      ...(name === definition.admin.titleField ? { title: true } : {}),
      ...(name === definition.admin.titleField &&
      definition.admin.list.thumbnailField !== null
        ? { thumbnail: definition.admin.list.thumbnailField }
        : {}),
      ...(fieldValue?.kind === "enum"
        ? {
            options: Object.fromEntries(
              fieldValue.values.map(value => [value, labelEnum(name, value)]),
            ),
          }
        : {}),
    };
  });
};

/** What `AutoFormCombobox` stores for a selected option. */
export const referenceOptionSchema = z.object({
  label: z.string(),
  value: z.string(),
});

export type ContentReferenceOption = z.infer<typeof referenceOptionSchema>;

export const isReferenceKind = (kind: ContentFieldKind): boolean =>
  kind === "relation" || kind === "user";

export const isCollectionFieldSpec = (field: ContentFormFieldSpec): boolean =>
  field.kind === "repeatable" || field.multiple === true;

const leafObjectSchema = (
  spec: ContentFormFieldSpec,
  values?: Record<string, unknown>,
): z.ZodObject<z.ZodRawShape> =>
  z.object(
    Object.fromEntries(
      (spec.fields ?? []).map(leaf => {
        const base = baseFieldSchema(leaf);
        const nullable = leaf.nullable ? base.nullable() : base;
        const current = values?.[leaf.name] ?? leaf.defaultValue;

        return [
          leaf.name,
          current === undefined
            ? leaf.required
              ? nullable
              : nullable.optional()
            : nullable.default(current),
        ];
      }),
    ),
  );

/** The shape a group's leaves hold in a form, before the form parses them. */
export const buildGroupFormSchema = (
  spec: ContentFormFieldSpec,
): z.ZodObject<z.ZodRawShape> => leafObjectSchema(spec);

const richTextFormSchema = (spec: ContentFormFieldSpec): z.ZodType => {
  const doc = z.looseObject({
    content: z.array(z.record(z.string(), z.unknown())).optional(),
    type: z.literal("doc"),
  });

  return spec.required && !spec.nullable
    ? doc
        // Without it a create form starts from `{}`, which the editor cannot
        // open and the refine below can never accept.
        .default(() => ({
          content: [{ type: "paragraph" }],
          type: "doc" as const,
        }))
        .refine(value => isRichTextDocument(value) && !isRichTextEmpty(value), {
          error: `${spec.label} is empty.`,
        })
    : doc;
};

const stringIdStrategy = (
  spec: ContentFormFieldSpec,
): ContentIdStrategy | undefined =>
  spec.kind === "relation" && spec.targetIdStrategy !== "serial"
    ? spec.targetIdStrategy
    : undefined;

const referenceSetSchema = (spec: ContentFormFieldSpec): z.ZodType => {
  const strategy = stringIdStrategy(spec);
  const schema = z.array(
    strategy === undefined ? z.number() : contentIdSchema(strategy),
  );

  return spec.minItems === undefined ? schema : schema.min(spec.minItems);
};

export const contentOptionValueToId = (
  spec: ContentFormFieldSpec,
  value: string,
): ContentId | null => {
  const strategy = stringIdStrategy(spec);

  return strategy === undefined
    ? Number(value)
    : contentIdFromKey(strategy, value);
};

const baseFieldSchema = (spec: ContentFormFieldSpec): z.ZodType => {
  switch (spec.kind) {
    case "blocks":
      return z.array(zodContentNode);
    case "boolean":
      return z.boolean();
    case "container":
      return z.number().int().positive();
    case "dateTime":
      // ISO strings all the way through the form - `z.toJSONSchema`, which
      // AutoForm runs on every schema, throws on `z.date()`.
      return z.iso.datetime();
    case "enum": {
      const values = (spec.options ?? []).map(option => option.value);

      return values.length > 0
        ? z.enum(values as [string, ...string[]])
        : z.string();
    }
    // What the form holds for a file is the `core_files.id` the API takes, which
    // is also what the mutation sends: the upload happens through its own
    // multipart route and hands the identifier back, so nothing binary is ever
    // part of this schema or of the JSON body built from it. A gallery holds the
    // list of them, in the order the editor arranged.
    case "file":
      if (spec.multiple) {
        return z
          .array(z.number().int().positive())
          .min(spec.minItems ?? 0)
          .max(spec.maxItems ?? Number.MAX_SAFE_INTEGER);
      }

      return z.number().int().positive();
    case "group":
      return leafObjectSchema(spec);
    case "number": {
      // A number input hands the form a string, so the form schema
      // coerces - `z.number()` would reject "0" and disable submit.
      let schema = spec.integer ? z.coerce.number().int() : z.coerce.number();
      if (spec.min !== undefined) schema = schema.min(spec.min);
      if (spec.max !== undefined) schema = schema.max(spec.max);

      return schema;
    }
    case "relation":
      // A to-many relation holds identifiers, not combobox options: the picker
      // renders the labels it fetched and stores what the API takes.
      if (spec.multiple) return referenceSetSchema(spec);

      return referenceOptionSchema;
    case "repeatable": {
      // `id` marks a child that already exists; a row without one is new. The
      // client id the editor uses for its React keys never crosses the wire.
      const row = leafObjectSchema(spec).extend({ id: z.number().optional() });

      return z
        .array(row)
        .min(spec.minItems ?? 0)
        .max(spec.maxItems ?? Number.MAX_SAFE_INTEGER);
    }
    case "richText":
      return richTextFormSchema(spec);
    case "user":
      // A to-many people field holds identifiers, exactly as a to-many relation
      // does: the set picker renders the names it fetched and stores what the
      // API takes.
      if (spec.multiple) return referenceSetSchema(spec);

      // `AutoFormCombobox` holds the whole option, not the id - the same shape
      // the blog plugin models by hand. `contentFormValuesToPayload` turns it
      // back into an identifier on submit.
      return referenceOptionSchema;
    default: {
      let schema = z.string();
      if (spec.minLength !== undefined) schema = schema.min(spec.minLength);
      if (spec.maxLength !== undefined) schema = schema.max(spec.maxLength);

      return schema;
    }
  }
};

const EMPTY_MEANS_UNSET: ReadonlySet<ContentFieldKind> = new Set([
  "dateTime",
  "slug",
]);

/**
 * The combobox needs the whole option to show a label, so an existing
 * identifier is paired with the label the list query already resolved.
 */
const toInitialValue = (
  fieldSpec: ContentFormFieldSpec,
  current: unknown,
  labels: Record<string, null | string>,
): unknown => {
  if (!isReferenceKind(fieldSpec.kind)) return current;
  // A to-many reference already holds what the API takes and what the set
  // picker renders - a list of identifiers - and the names behind them are
  // resolved by the picker itself rather than carried on the row.
  if (fieldSpec.multiple === true) return current;
  if (current === null || current === undefined) return undefined;

  const id =
    typeof current === "number" || typeof current === "string"
      ? contentIdKey(current)
      : "";

  return { label: labels[fieldSpec.name] ?? id, value: id };
};

export const contentTitleFromValues = (
  spec: ContentFormSpec,
  values: Record<string, unknown>,
  locale?: string,
): string | undefined => {
  if (spec.titleField === null) return undefined;

  const raw = values[spec.titleField];
  const value = Array.isArray(raw)
    ? resolveLangValue(raw as MultiLangValue, {
        defaultLanguage: spec.defaultLocale,
        locale: locale ?? spec.defaultLocale ?? "",
      })
    : raw;

  return typeof value === "string" && value.trim() !== "" ? value : undefined;
};

export const contentFormValuesToPayload = (
  spec: ContentFormSpec,
  values: Record<string, unknown>,
): Record<string, unknown> => {
  const fields = new Map<string, ContentFormFieldSpec>();
  for (const field of spec.fields) {
    if (field.localized || !fields.has(field.name))
      fields.set(field.name, field);
  }

  return Object.fromEntries(
    Object.entries(values)
      .filter(([name]) => !fields.get(name)?.localized)
      .map(([name, value]) => {
        const field = fields.get(name);
        // Only a single-reference combobox holds a label alongside the ID.
        if (!field || field.multiple || !isReferenceKind(field.kind)) {
          return [name, value];
        }

        const id = (value as ContentReferenceOption | null | undefined)?.value;
        return [name, id ? contentOptionValueToId(field, id) : null];
      }),
  );
};

const localizedValueForApi = (
  fieldSpec: ContentFormFieldSpec,
  raw: unknown,
): unknown => {
  if (fieldSpec.kind === "richText") {
    if (isRichTextDocument(raw) && !isRichTextEmpty(raw)) return raw;

    return fieldSpec.nullable ? null : undefined;
  }

  if (typeof raw !== "string") return undefined;
  if (raw.trim() !== "") return raw;
  // An empty slug means "derive it from the source field in this language".
  if (EMPTY_MEANS_UNSET.has(fieldSpec.kind)) return undefined;
  if (fieldSpec.nullable) return null;

  return undefined;
};

export const contentFormValuesToTranslations = (
  spec: ContentFormSpec,
  values: Record<string, unknown>,
): Record<string, Record<string, unknown>> => {
  const byLocale = new Map<string, Map<string, unknown>>();

  for (const fieldSpec of spec.fields) {
    if (fieldSpec.localized !== true) continue;

    const entries = values[fieldSpec.name];
    if (!Array.isArray(entries)) continue;

    for (const entry of entries as MultiLangValue<unknown>) {
      const locale = entry.languageCode;
      if (typeof locale !== "string" || locale === "") continue;

      const value = localizedValueForApi(fieldSpec, entry.value ?? "");
      if (value === undefined) continue;

      const fields = byLocale.get(locale);
      if (fields) fields.set(fieldSpec.name, value);
      else byLocale.set(locale, new Map([[fieldSpec.name, value]]));
    }
  }

  return Object.fromEntries(
    Array.from(byLocale, ([locale, fields]) => [
      locale,
      Object.fromEntries(fields),
    ]),
  );
};

export const contentFormInitialValues = (
  spec: ContentFormSpec,
  data?: Record<string, unknown>,
  translations: readonly {
    locale: string;
    values: Record<string, unknown>;
  }[] = [],
): Record<string, unknown> | undefined => {
  if (!data && translations.length === 0) return data;

  const initial: Record<string, unknown> = { ...data };

  // Keep the first position and the last values for repeated locales.
  const byLocale = new Map(translations.map(row => [row.locale, row.values]));
  for (const { kind, localized, name } of spec.fields) {
    if (!localized) continue;

    initial[name] = Array.from(byLocale, ([languageCode, values]) => {
      const stored = values[name];
      if (kind === "richText") {
        return {
          languageCode,
          value: isRichTextDocument(stored) ? stored : null,
        };
      }

      return { languageCode, value: typeof stored === "string" ? stored : "" };
    });
  }

  return initial;
};

const localizedRichTextSchema = (
  fieldSpec: ContentFormFieldSpec,
  defaultLocale: null | string,
  initial: MultiLangValue<unknown>,
): z.ZodType =>
  z
    .array(
      z.object({
        languageCode: z.string(),
        value: richTextFormSchema({ ...fieldSpec, required: false }).nullable(),
      }),
    )
    .superRefine((rows, ctx) => {
      if (!fieldSpec.required || fieldSpec.nullable || defaultLocale === null) {
        return;
      }

      const stored = rows.find(
        row => row.languageCode === defaultLocale,
      )?.value;
      if (!isRichTextDocument(stored) || isRichTextEmpty(stored)) {
        ctx.addIssue({
          code: "custom",
          message: `${fieldSpec.label} is required in "${defaultLocale}", the language every record is stored in.`,
        });
      }
    })
    .default(initial);

const localizedFieldSchema = (
  fieldSpec: ContentFormFieldSpec,
  defaultLocale: null | string,
  initial: MultiLangValue,
): z.ZodType => {
  // `maxLength` on the item, so the rendered input carries the attribute and the
  // language switcher can read it back through `getMultiLangConstraints`.
  // `minLength` deliberately is not: an empty box would fail it, and an empty box
  // is how "no translation" looks.
  let value = z.string();
  if (fieldSpec.maxLength !== undefined) value = value.max(fieldSpec.maxLength);

  const entries = z.array(z.object({ languageCode: z.string(), value }));

  return entries
    .superRefine((rows, ctx) => {
      for (const row of rows) {
        const text = row.value ?? "";
        if (text.trim() === "") continue;
        if (
          fieldSpec.minLength !== undefined &&
          text.length < fieldSpec.minLength
        ) {
          ctx.addIssue({
            code: "custom",
            message: `${fieldSpec.label} needs at least ${fieldSpec.minLength} characters in "${row.languageCode}".`,
          });
        }
      }

      if (!fieldSpec.required || fieldSpec.nullable || defaultLocale === null) {
        return;
      }

      if (getLangValue(rows, defaultLocale).trim() === "") {
        ctx.addIssue({
          code: "custom",
          message: `${fieldSpec.label} is required in "${defaultLocale}", the language every record is stored in.`,
        });
      }
    })
    .default(initial);
};

/**
 * Rebuilds the AutoForm schema on the client.
 *
 * Mirrors the server's create schema, with two differences: existing values are
 * folded in as Zod defaults so `AutoForm`'s `getDefaults` prefills the edit
 * form, and every rule is written against what the DOM actually produces -
 * strings from number inputs, `""` from a cleared picker.
 */
export const buildFormSchemaFromSpec = (
  spec: ContentFormSpec,
  values?: Record<string, unknown>,
): z.ZodObject<z.ZodRawShape> =>
  z.object(
    Object.fromEntries(
      spec.fields.map(fieldSpec => {
        // A localized field holds every language at once, so its rules are
        // per-language rather than per-field.
        if (fieldSpec.localized === true && fieldSpec.kind === "richText") {
          return [
            fieldSpec.name,
            localizedRichTextSchema(
              fieldSpec,
              spec.defaultLocale,
              (values?.[fieldSpec.name] as
                | MultiLangValue<unknown>
                | undefined) ?? [],
            ),
          ];
        }

        if (fieldSpec.localized === true) {
          return [
            fieldSpec.name,
            localizedFieldSchema(
              fieldSpec,
              spec.defaultLocale,
              (values?.[fieldSpec.name] as MultiLangValue | undefined) ?? [],
            ),
          ];
        }

        // A group builds its leaf defaults from the value it is editing, which
        // a shared `baseFieldSchema` cannot see.
        if (fieldSpec.kind === "group") {
          const current = values?.[fieldSpec.name] as
            | null
            | Record<string, unknown>
            | undefined;
          const object = leafObjectSchema(fieldSpec, current ?? undefined);
          const nullable: z.ZodType = fieldSpec.nullable
            ? object.nullable()
            : object;

          return [
            fieldSpec.name,
            // `seo: null` is a real state a nullable group can be in, and the
            // form has to open on it rather than on an empty object. A nullable
            // group is `anyOf` in JSON Schema, which `getDefaults` cannot
            // recurse into, so the whole stored object is the default.
            current === undefined
              ? nullable.optional()
              : nullable.default(current),
          ];
        }

        const base =
          isReferenceKind(fieldSpec.kind) &&
          !fieldSpec.multiple &&
          fieldSpec.required
            ? baseFieldSchema(fieldSpec).refine(
                option => (option as ContentReferenceOption).value !== "",
              )
            : baseFieldSchema(fieldSpec);
        const nullable = fieldSpec.nullable ? base.nullable() : base;
        const labels = (values?.labels ?? {}) as Record<string, null | string>;
        const current = toInitialValue(
          fieldSpec,
          values?.[fieldSpec.name],
          labels,
        );
        // A value saved before a field existed reads as `null`; a field that
        // cannot be `null` opens on its default instead, as the API reads it.
        const stored =
          current === null && !fieldSpec.nullable ? undefined : current;
        const initial =
          stored === undefined
            ? // Any to-many field opens on the empty set rather than on nothing -
              // a reference picker, a gallery, all of them. Two reasons, and the
              // second is the load-bearing one: the control renders a list, so
              // `undefined` would make its first render a different shape from
              // every later one; and `min` is enforced on the *form* schema, so a
              // `min: 1` field left as `undefined` would satisfy `.optional()`
              // and let a save through that the API then refuses.
              fieldSpec.multiple === true
              ? []
              : fieldSpec.defaultValue
            : stored;

        let schema: z.ZodType;
        if (initial !== undefined) {
          schema = nullable.default(initial);
        } else {
          schema = fieldSpec.required ? nullable : nullable.optional();
        }

        if (EMPTY_MEANS_UNSET.has(fieldSpec.kind)) {
          const unset = fieldSpec.nullable ? null : undefined;
          schema = z.preprocess(
            value => (value === "" ? unset : value),
            schema,
          );
        }

        return [fieldSpec.name, schema];
      }),
    ),
  );

export const contentFormFieldToApi = (
  spec: ContentFormSpec,
  fieldSpec: ContentFormFieldSpec,
  value: unknown,
  locale: null | string,
): undefined | { value: unknown } => {
  if (fieldSpec.localized === true) {
    if (locale === null) return undefined;

    const converted = localizedValueForApi(
      fieldSpec,
      getLangValue(value as MultiLangValue | undefined, locale),
    );

    return converted === undefined ? undefined : { value: converted };
  }

  const schema = buildFormSchemaFromSpec({ ...spec, fields: [fieldSpec] })
    .shape[fieldSpec.name];
  const parsed = z.safeParse(schema, value);
  if (!parsed.success || parsed.data === undefined) return undefined;

  return {
    value: contentFormValuesToPayload(spec, { [fieldSpec.name]: parsed.data })[
      fieldSpec.name
    ],
  };
};

export const contentApiValueToFormField = (
  fieldSpec: ContentFormFieldSpec,
  value: unknown,
  current: unknown,
  locale: null | string,
): unknown => {
  if (fieldSpec.localized === true) {
    if (locale === null) return current;

    return upsertLangValue(
      current as MultiLangValue | undefined,
      locale,
      typeof value === "string" ? value : "",
    );
  }

  const shown = current as null | Partial<ContentReferenceOption> | undefined;
  const label =
    shown?.value !== undefined && shown.value === String(value)
      ? (shown.label ?? null)
      : null;

  return toInitialValue(fieldSpec, value, { [fieldSpec.name]: label });
};
