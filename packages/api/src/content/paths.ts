import type {
  ContentFieldDescriptor,
  ContentFieldMap,
  ContentFileField,
  ContentLeafColumn,
  ContentReferenceField,
  ContentRepeatableField,
} from "./types";

import { CONTENT_ADVANCED_LEAF_KINDS, CONTENT_PATH_SEPARATOR } from "./const";

/** `("seo", "title")` -> `"seo.title"`. */
export const contentFieldPath = (owner: string, leaf: string): string =>
  `${owner}${CONTENT_PATH_SEPARATOR}${leaf}`;

/** `"seo.title"` -> `["seo", "title"]`, or `null` when it is not a path. */
export const splitContentFieldPath = (
  path: string,
): [string, string] | null => {
  const separator = path.indexOf(CONTENT_PATH_SEPARATOR);
  if (separator <= 0 || separator === path.length - 1) return null;

  const owner = path.slice(0, separator);
  const leaf = path.slice(separator + 1);
  // Exactly one separator: reading `a.b.c` as `a` + `b.c` would generate a
  // column nobody declared.
  if (leaf.includes(CONTENT_PATH_SEPARATOR)) return null;

  return [owner, leaf];
};

export const isContentFieldPath = (path: string): boolean =>
  splitContentFieldPath(path) !== null;

/**
 * `("seo", "title")` -> `"seoTitle"`. camelCase like every VitNode column:
 * Drizzle has no `casing` transform here, so a column key is the SQL name
 * verbatim.
 */
export const contentLeafColumnName = (owner: string, leaf: string): string =>
  `${owner}${leaf.charAt(0).toUpperCase()}${leaf.slice(1)}`;

const leafKinds: ReadonlySet<string> = new Set(CONTENT_ADVANCED_LEAF_KINDS);

/** Whether a descriptor may sit inside a group or a repeatable. */
export const isContentLeafKind = (kind: string): boolean => leafKinds.has(kind);

export const isContentGroupField = (
  fieldValue: ContentFieldDescriptor,
): boolean => fieldValue.kind === "group";

export const isContentRepeatableField = (
  fieldValue: ContentFieldDescriptor,
): boolean => fieldValue.kind === "repeatable";

/**
 * Whether a reference field (`relation`, `user` or `file`) holds many targets,
 * and so is a junction table rather than a column.
 *
 * Deliberately not a type guard: narrowing would also narrow every `else`
 * branch to "not a reference at all", when those branches are usually about the
 * to-one case.
 */
export const isContentReferenceCollection = (
  fieldValue: ContentFieldDescriptor,
): boolean =>
  (fieldValue.kind === "file" ||
    fieldValue.kind === "relation" ||
    fieldValue.kind === "user") &&
  fieldValue.multiple;

/**
 * Whether a field is a to-many file field, whose junction points at
 * `core_files`. {@link isContentReferenceCollection} covers all three
 * collection kinds.
 */
export const isContentFileCollection = (
  fieldValue: ContentFieldDescriptor,
): boolean => fieldValue.kind === "file" && fieldValue.multiple;

/** Every descriptor that can be the near side of a generated junction table. */
export type ContentCollectionReference =
  | ContentFileField
  | ContentReferenceField;

/** The to-many reference descriptor, or `null` when the field is not one. */
export const asContentReferenceCollection = (
  fieldValue: ContentFieldDescriptor,
): ContentCollectionReference | null =>
  isContentReferenceCollection(fieldValue)
    ? (fieldValue as ContentCollectionReference)
    : null;

/** The repeatable descriptor, or `null` when the field is not one. */
export const asContentRepeatableField = (
  fieldValue: ContentFieldDescriptor,
): ContentRepeatableField | null =>
  fieldValue.kind === "repeatable" ? fieldValue : null;

/** Whether a field's value lives somewhere other than its row. */
export const isContentCollectionField = (
  fieldValue: ContentFieldDescriptor,
): boolean =>
  isContentRepeatableField(fieldValue) ||
  isContentReferenceCollection(fieldValue);

/** The inner field map of a group or a repeatable, or an empty one. */
export const contentInnerFields = (
  fieldValue: ContentFieldDescriptor,
): ContentFieldMap => {
  if (fieldValue.kind === "group" || fieldValue.kind === "repeatable") {
    return fieldValue.fields;
  }

  return {};
};

/**
 * Every group leaf of a field map, in declaration order. The order decides
 * generated column order, schema key order and the bytes of a revision
 * snapshot, so two equal states serialise identically.
 */
export const contentLeafColumns = (
  fields: ContentFieldMap,
): ContentLeafColumn[] => {
  const leaves: ContentLeafColumn[] = [];

  for (const [group, fieldValue] of Object.entries(fields)) {
    if (fieldValue.kind !== "group") continue;

    for (const leaf of Object.keys(contentInnerFields(fieldValue))) {
      leaves.push({
        columnName: contentLeafColumnName(group, leaf),
        group,
        leaf,
        localized: fieldValue.localized,
        path: contentFieldPath(group, leaf),
      });
    }
  }

  return leaves;
};

/**
 * A field map flattened into the columns it generates: a scalar keeps its name,
 * a group contributes one entry per leaf under the generated column name, and
 * the two collection kinds disappear, as they are not columns on this table.
 */
export const contentStorageColumns = (
  fields: ContentFieldMap,
): ContentFieldMap => {
  const columns: ContentFieldMap = {};

  for (const [name, fieldValue] of Object.entries(fields)) {
    if (isContentCollectionField(fieldValue)) continue;

    if (fieldValue.kind !== "group") {
      columns[name] = fieldValue;
      continue;
    }

    const inner = contentInnerFields(fieldValue);
    for (const [leaf, leafValue] of Object.entries(inner)) {
      // The leaf's own nullability, unchanged: `resolveContentAdvanced` has
      // proven that a nullable group's leaves are all nullable and an optional
      // group's are nullable or defaulted.
      columns[contentLeafColumnName(name, leaf)] = leafValue;
    }
  }

  return columns;
};

export interface ContentAdvancedPartition {
  /** Group descriptors, by field name. */
  groups: ContentFieldMap;
  /**
   * To-many reference descriptors (`relation`, `user` and `file`), by field
   * name - everything that generates a junction table.
   */
  referenceCollections: ContentFieldMap;
  /** Repeatable descriptors, by field name. */
  repeatables: ContentFieldMap;
  /** Everything that is one column on the row: scalars only. */
  scalars: ContentFieldMap;
}

/** Splits a field map by *where and how* each field is stored. */
export const partitionContentStorage = (
  fields: ContentFieldMap,
): ContentAdvancedPartition => {
  const groups: ContentFieldMap = {};
  const referenceCollections: ContentFieldMap = {};
  const repeatables: ContentFieldMap = {};
  const scalars: ContentFieldMap = {};

  for (const [name, fieldValue] of Object.entries(fields)) {
    if (isContentReferenceCollection(fieldValue)) {
      referenceCollections[name] = fieldValue;
      continue;
    }
    if (fieldValue.kind === "repeatable") {
      repeatables[name] = fieldValue;
      continue;
    }
    if (fieldValue.kind === "group") {
      groups[name] = fieldValue;
      continue;
    }
    scalars[name] = fieldValue;
  }

  return { groups, referenceCollections, repeatables, scalars };
};

/**
 * Turns a logical (nested) value object into the flat column record Drizzle
 * writes.
 *
 * Only the keys the caller supplied are emitted, so `{ seo: { description } }`
 * produces `{ seoDescription }` and leaves the title untouched. `seo: null`
 * sets every leaf column to `null`.
 */
export const contentValuesToColumns = (
  fields: ContentFieldMap,
  values: Record<string, unknown>,
): Record<string, unknown> => {
  const columns: Record<string, unknown> = {};

  for (const [name, value] of Object.entries(values)) {
    const fieldValue = fields[name];

    if (fieldValue?.kind !== "group") {
      // A collection is not a column; the store writes it.
      if (fieldValue && isContentCollectionField(fieldValue)) continue;

      columns[name] = value;
      continue;
    }

    const inner = contentInnerFields(fieldValue);

    if (value === null) {
      for (const leaf of Object.keys(inner)) {
        columns[contentLeafColumnName(name, leaf)] = null;
      }
      continue;
    }

    if (typeof value !== "object") continue;

    for (const [leaf, leafValue] of Object.entries(
      value as Record<string, unknown>,
    )) {
      if (!(leaf in inner)) continue;

      columns[contentLeafColumnName(name, leaf)] = leafValue;
    }
  }

  return columns;
};

/**
 * Turns a flat database row back into the logical (nested) shape. A nullable
 * group whose every leaf column is `NULL` reads back as `null`, which is why
 * such a group requires every leaf to be nullable.
 */
export const contentColumnsToValues = (
  fields: ContentFieldMap,
  row: Record<string, unknown>,
): Record<string, unknown> => {
  const values: Record<string, unknown> = {};

  for (const [name, fieldValue] of Object.entries(fields)) {
    if (isContentCollectionField(fieldValue)) continue;

    if (fieldValue.kind !== "group") {
      if (name in row) values[name] = row[name];
      continue;
    }

    const inner = contentInnerFields(fieldValue);
    const leaves = Object.keys(inner);
    // A group whose columns were not selected is absent rather than empty, so a
    // projection without `seo` does not look like a record without SEO.
    if (!leaves.some(leaf => contentLeafColumnName(name, leaf) in row)) {
      continue;
    }

    const nested: Record<string, unknown> = {};
    let allNull = true;

    for (const leaf of leaves) {
      const value = row[contentLeafColumnName(name, leaf)] ?? null;
      if (value !== null) allNull = false;

      nested[leaf] = value;
    }

    values[name] = fieldValue.nullable && allNull ? null : nested;
  }

  return values;
};

/**
 * Reads one group leaf out of a row, whether it carries the flattened column
 * (`seoTitle`) or the nested object (`seo.title`), as a translation's `values`
 * does.
 *
 * `undefined` means the leaf is not represented at all: a projection without
 * `seo` must not look like a record whose SEO is empty.
 */
export const readContentLeaf = (
  values: Record<string, unknown>,
  group: string,
  leaf: string,
): unknown => {
  const column = contentLeafColumnName(group, leaf);
  if (column in values) return values[column] ?? null;

  if (!(group in values)) return undefined;

  const nested = values[group];
  if (nested === null || nested === undefined) return null;
  if (typeof nested !== "object" || Array.isArray(nested)) return undefined;

  return (nested as Record<string, unknown>)[leaf] ?? null;
};

/**
 * Reads one canonical path out of a logical value object: `"seo.title"` reads
 * through the group and answers `null` when the group itself is `null`.
 */
export const readContentPath = (
  values: Record<string, unknown>,
  path: string,
): unknown => {
  const parts = splitContentFieldPath(path);
  if (!parts) return values[path];

  const [owner, leaf] = parts;
  const container = values[owner];
  if (container === null || container === undefined) return null;
  if (typeof container !== "object" || Array.isArray(container)) return null;

  return (container as Record<string, unknown>)[leaf] ?? null;
};
