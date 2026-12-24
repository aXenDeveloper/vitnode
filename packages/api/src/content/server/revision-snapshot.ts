import type {
  ContentRevisionSnapshot,
  ContentSnapshotScalar,
  ContentSnapshotValue,
  ContentTranslationRevisionSnapshot,
} from "../revisions";
import type { AnyContentTypeDefinition, ContentFieldMap } from "../types";

import { CONTENT_REVISION_SNAPSHOT_VERSION } from "../const";
import {
  contentIdsOf,
  contentRelationStrategy,
  requireContentId,
} from "../ids";
import { partitionContentFields } from "../localization";
import {
  contentInnerFields,
  isContentReferenceCollection,
  readContentLeaf,
} from "../paths";
import { isRichTextDocument } from "../rich-text/document";

const toIso = (value: unknown): string => {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return value;

  return new Date(0).toISOString();
};

const toIsoOrNull = (value: unknown): null | string => {
  if (value === null || value === undefined) return null;

  return toIso(value);
};

const toSnapshotValue = (value: unknown): ContentSnapshotScalar => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();

  const type = typeof value;
  if (type === "boolean" || type === "number" || type === "string") {
    return value as ContentSnapshotScalar;
  }

  return null;
};

const toFieldSnapshot = (
  definition: AnyContentTypeDefinition,
  name: string,
  fieldValue: ContentFieldMap[string],
  values: Record<string, unknown>,
): ContentSnapshotValue => {
  if (fieldValue.kind === "group") {
    const inner = contentInnerFields(fieldValue);
    const leaves = Object.keys(inner);
    const nested: Record<string, ContentSnapshotScalar> = {};
    let allNull = true;

    for (const leaf of leaves) {
      // A base snapshot reads flattened columns and a translation snapshot
      // nested values; both have to produce the same shape.
      const snapshot = toSnapshotValue(readContentLeaf(values, name, leaf));
      if (snapshot !== null) allNull = false;

      nested[leaf] = snapshot;
    }

    return fieldValue.nullable && allNull ? null : nested;
  }

  if (isContentReferenceCollection(fieldValue)) {
    const value = values[name];

    return Array.isArray(value)
      ? contentIdsOf(
          fieldValue.kind === "relation"
            ? contentRelationStrategy(definition, fieldValue)
            : "serial",
          value,
        )
      : [];
  }

  if (fieldValue.kind === "richText") {
    const value = values[name];

    return isRichTextDocument(value) ? value : null;
  }

  if (fieldValue.kind === "repeatable") {
    const value = values[name];
    if (!Array.isArray(value)) return [];

    const leaves = Object.keys(contentInnerFields(fieldValue));

    return (value as Record<string, unknown>[]).map(row => ({
      id: toSnapshotValue(row.id),
      ...Object.fromEntries(
        leaves.map(leaf => [leaf, toSnapshotValue(row[leaf])]),
      ),
    }));
  }

  return toSnapshotValue(values[name]);
};

export const contentRevisionSnapshot = (
  definition: AnyContentTypeDefinition,
  row: object,
): ContentRevisionSnapshot => {
  const values = row as Record<string, unknown>;
  const fields: Record<string, ContentSnapshotValue> = {};
  const { collectionFields, sharedFields } = partitionContentFields(
    definition.fields,
  );

  // Collections are part of a record's editable state, so a history without
  // them could not restore it.
  const snapshotFields: ContentFieldMap = {
    ...sharedFields,
    ...collectionFields,
  };
  for (const [name, fieldValue] of Object.entries(snapshotFields)) {
    fields[name] = toFieldSnapshot(definition, name, fieldValue, values);
  }
  // Restoring a revision restores its tags (see `withContentTagsStore`).
  if (definition.tags.enabled) {
    fields.tags = Array.isArray(values.tags)
      ? values.tags.filter(
          (id): id is number =>
            typeof id === "number" && Number.isSafeInteger(id),
        )
      : [];
  }

  const snapshot: ContentRevisionSnapshot = {
    contentTypeId: definition.id,
    createdAt: toIso(values.createdAt),
    fields,
    id: requireContentId(definition.idStrategy, values.id, definition.id),
    schemaVersion: CONTENT_REVISION_SNAPSHOT_VERSION,
    updatedAt: toIso(values.updatedAt),
    version: typeof values.version === "number" ? values.version : 1,
  };

  if (definition.publication.enabled) {
    snapshot.publication = {
      publishedAt: toIsoOrNull(values.publishedAt),
      status: typeof values.status === "string" ? values.status : "draft",
    };
  }

  if (definition.visibility.enabled) {
    snapshot.visibility = {
      hiddenAt: toIsoOrNull(values.hiddenAt),
      hiddenBy: typeof values.hiddenBy === "number" ? values.hiddenBy : null,
    };
  }

  return snapshot;
};

export const contentSnapshotRow = (
  snapshot: ContentRevisionSnapshot,
): Record<string, unknown> => ({
  ...snapshot.fields,
  createdAt: snapshot.createdAt,
  id: snapshot.id,
  publishedAt: snapshot.publication?.publishedAt ?? null,
  updatedAt: snapshot.updatedAt,
});

export const projectRevisionSnapshot = (
  definition: AnyContentTypeDefinition,
  snapshot: ContentRevisionSnapshot,
): Record<string, ContentSnapshotValue> => {
  const { collectionFields, sharedFields } = partitionContentFields(
    definition.fields,
  );

  const projected = projectSnapshotFields(
    { ...sharedFields, ...collectionFields },
    snapshot.fields,
  );
  // A revision from before tags existed leaves the record's own alone.
  if (definition.tags.enabled && Array.isArray(snapshot.fields.tags)) {
    projected.tags = snapshot.fields.tags;
  }

  return projected;
};

const projectSnapshotFields = (
  restorable: ContentFieldMap,
  stored: Record<string, ContentSnapshotValue>,
): Record<string, ContentSnapshotValue> => {
  const projected: Record<string, ContentSnapshotValue> = {};

  for (const [name, fieldValue] of Object.entries(restorable)) {
    if (!(name in stored)) continue;

    const value = stored[name];

    // A leaf the group has since dropped is ignored, like a dropped field: the
    // strict object schema would turn every old revision into a permanent 422.
    if (fieldValue.kind === "group" || fieldValue.kind === "repeatable") {
      const leaves = Object.keys(contentInnerFields(fieldValue));

      if (fieldValue.kind === "group") {
        projected[name] =
          value === null ||
          typeof value !== "object" ||
          Array.isArray(value) ||
          isRichTextDocument(value)
            ? null
            : pickLeaves(value, leaves);
        continue;
      }

      projected[name] = Array.isArray(value)
        ? (value as Record<string, ContentSnapshotScalar>[]).map(row => ({
            // `id` is carried through so a restore can match the child rather
            // than recreate it; `prepareRestore` drops the ones that are gone.
            ...(typeof row.id === "number" ? { id: row.id } : {}),
            ...pickLeaves(row, leaves),
          }))
        : [];
      continue;
    }

    projected[name] = value;
  }

  return projected;
};

const pickLeaves = (
  values: Record<string, ContentSnapshotScalar>,
  leaves: readonly string[],
): Record<string, ContentSnapshotScalar> =>
  Object.fromEntries(
    leaves.filter(leaf => leaf in values).map(leaf => [leaf, values[leaf]]),
  );

export const contentTranslationRevisionSnapshot = (
  definition: AnyContentTypeDefinition,
  row: object,
  { languageId, locale }: { languageId: number; locale: string },
): ContentTranslationRevisionSnapshot => {
  const values = row as Record<string, unknown>;
  const fields: Record<string, ContentSnapshotValue> = {};
  const { localizedFields } = partitionContentFields(definition.fields);

  // The shared half's snapshotter: the scalar coercion returns `null` for an
  // object and would silently record every localized group as absent.
  for (const [name, fieldValue] of Object.entries(localizedFields)) {
    fields[name] = toFieldSnapshot(definition, name, fieldValue, values);
  }

  const snapshot: ContentTranslationRevisionSnapshot = {
    contentTypeId: definition.id,
    createdAt: toIso(values.createdAt),
    fields,
    itemId: requireContentId(
      definition.idStrategy,
      values.itemId,
      definition.id,
    ),
    languageId,
    locale,
    schemaVersion: CONTENT_REVISION_SNAPSHOT_VERSION,
    updatedAt: toIso(values.updatedAt),
    version: typeof values.version === "number" ? values.version : 1,
  };

  if (definition.publication.enabled) {
    snapshot.publication = {
      publishedAt: toIsoOrNull(values.publishedAt),
      status: typeof values.status === "string" ? values.status : "draft",
    };
  }

  return snapshot;
};

/** The localized counterpart of {@link contentSnapshotRow}. */
export const contentTranslationSnapshotRow = (
  snapshot: ContentTranslationRevisionSnapshot,
): Record<string, unknown> => ({
  ...snapshot.fields,
  createdAt: snapshot.createdAt,
  itemId: snapshot.itemId,
  languageId: snapshot.languageId,
  publishedAt: snapshot.publication?.publishedAt ?? null,
  updatedAt: snapshot.updatedAt,
  version: snapshot.version,
});

export const projectTranslationRevisionSnapshot = (
  definition: AnyContentTypeDefinition,
  snapshot: ContentTranslationRevisionSnapshot,
): Record<string, ContentSnapshotValue> => {
  const { localizedFields } = partitionContentFields(definition.fields);

  return projectSnapshotFields(localizedFields, snapshot.fields);
};
