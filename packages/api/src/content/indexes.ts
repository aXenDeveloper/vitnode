import type {
  ContentFieldMap,
  ContentIndexConfig,
  ResolvedContentIndex,
} from "./types";

import {
  CONTENT_IDENTIFIER_MAX_LENGTH,
  CONTENT_INDEX_NAME_PATTERN,
  CONTENT_SYSTEM_FIELDS,
} from "./const";
import { uniqueFieldSet } from "./define-shared";
import { ContentEngineError } from "./errors";
import { clampWithFingerprint } from "./hash";

/** `createdAt` -> `created_at`, matching the SQL identifiers in migrations. */
export const toSnakeCase = (value: string): string =>
  value.replace(/[A-Z]/g, match => `_${match.toLowerCase()}`);

/** Keeps an index name inside Postgres' 63-character identifier limit. */
export const shortenIdentifier = (name: string): string =>
  clampWithFingerprint(name, CONTENT_IDENTIFIER_MAX_LENGTH);

/**
 * The deterministic name of a generated index: `<table>_<columns>_idx`, or
 * `_key` when it is unique - the suffix Postgres itself uses for unique
 * constraints.
 */
export const contentIndexName = ({
  columns,
  tableName,
  unique = false,
}: {
  columns: readonly string[];
  tableName: string;
  unique?: boolean;
}): string =>
  shortenIdentifier(
    [tableName, ...columns.map(toSnakeCase), unique ? "key" : "idx"].join("_"),
  );

/**
 * The deterministic name of the generated translation table's primary key.
 *
 * Named explicitly rather than left to Drizzle's default so it survives the
 * identifier-length clamp: a long base table name plus `_translations` plus
 * `_itemId_languageId_pk` passes 63 characters easily, and Postgres truncates
 * silently.
 */
export const contentTranslationPrimaryKeyName = (
  translationTableName: string,
): string =>
  shortenIdentifier(`${translationTableName}_item_id_language_id_pk`);

/**
 * Every index the generated translation table carries.
 *
 * The composite primary key already serves lookups by `(itemId, languageId)` and
 * by `itemId` alone (a B-tree can use any prefix of its key), so neither is
 * repeated here. What it cannot serve:
 *
 * 1. `languageId` on its own - "every row in Polish", and the lookup a language
 *    delete has to make before it is allowed to proceed,
 * 2. one unique index per localized slug, scoped to the language - which is what
 *    lets `/en/about` and `/pl/about` coexist while a second English `about` is
 *    a 409,
 * 3. `(languageId, status)` when the content type has publication - the public
 *    read's "every published Polish translation" and the AdminCP's per-locale
 *    completeness counts both start there. It supersedes (1), which is a prefix
 *    of it, so the two are deduplicated below rather than both created.
 */
export const resolveContentTranslationIndexes = ({
  contentTypeId,
  localizedFields,
  publication = false,
  translationTableName,
}: {
  contentTypeId: string;
  localizedFields: ContentFieldMap;
  publication?: boolean;
  translationTableName: string;
}): ResolvedContentIndex[] => {
  const indexes = [
    named(translationTableName, {
      on: publication ? ["languageId", "status"] : ["languageId"],
    }),
  ];
  for (const [name, field] of Object.entries(localizedFields)) {
    if (field.kind === "slug") {
      indexes.push(
        named(translationTableName, { on: ["languageId", name], unique: true }),
      );
    }
  }
  return checkIndexNames(contentTypeId, indexes, "Translation indexes");
};

const checkIndexNames = (
  contentTypeId: string,
  indexes: ResolvedContentIndex[],
  label: string,
) => {
  const byName = new Map<string, ResolvedContentIndex>();
  for (const index of indexes) {
    const collision = byName.get(index.name);
    if (collision) {
      throw new ContentEngineError(
        `${label} on [${collision.on.join(", ")}] and [${index.on.join(", ")}] both resolve to the name "${index.name}".`,
        { contentTypeId },
      );
    }
    byName.set(index.name, index);
  }

  return indexes;
};

/**
 * Identity of an index for deduplication. Column order matters: an index on
 * `(status, createdAt)` cannot serve a lookup on `(createdAt, status)`.
 */
const signatureOf = (columns: readonly string[]): string => columns.join(",");

const assertDeclaredIndex = (
  contentTypeId: string,
  index: ContentIndexConfig,
): void => {
  if (index.on.length === 0) {
    throw new ContentEngineError("An index needs at least one column.", {
      contentTypeId,
    });
  }

  if (index.on.length > 1) {
    uniqueFieldSet(
      contentTypeId,
      `Index on [${index.on.join(", ")}]`,
      index.on,
    );
  }

  if (index.name === undefined) return;

  if (!CONTENT_INDEX_NAME_PATTERN.test(index.name)) {
    throw new ContentEngineError(
      `Index name "${index.name}" must be snake_case and start with a lowercase letter.`,
      { contentTypeId },
    );
  }

  if (index.name.length > CONTENT_IDENTIFIER_MAX_LENGTH) {
    throw new ContentEngineError(
      `Index name "${index.name}" is longer than the Postgres identifier limit of ${CONTENT_IDENTIFIER_MAX_LENGTH} characters.`,
      { contentTypeId },
    );
  }
};

const named = (
  tableName: string,
  index: ContentIndexConfig,
): ResolvedContentIndex => ({
  name:
    index.name ??
    contentIndexName({ columns: index.on, tableName, unique: index.unique }),
  on: [...index.on],
  unique: index.unique ?? false,
});

/**
 * Expands the declared indexes into the full set the table will carry, then
 * removes the redundant ones.
 *
 * Five sources feed in, in descending precedence:
 *
 * 1. `indexes` declared on the content type,
 * 2. `field.text({ unique: true })` and every `field.slug()`, which is always
 *    unique - a slug is a URL, and two rows cannot share one,
 * 3. every foreign key (`relation`, `user` and `file` fields),
 * 4. `createdAt` and `updatedAt`, which back the default ordering,
 * 5. `(status, publishedAt)` when publication is enabled - one composite index
 *    serving both the published predicate and the default public ordering.
 *
 * Two entries covering the same columns collapse into one: the first name wins,
 * and the index is unique if *any* of them asked for uniqueness. So declaring
 * `{ on: ["category"] }` simply renames the automatic foreign-key index rather
 * than adding a second one, and declaring `{ on: ["code"], unique: true }`
 * beside `field.text({ unique: true })` still yields exactly one index.
 *
 * Names are only checked against *this* content type here. Postgres scopes index
 * names to the schema, so `validateContentTypes` re-checks them across every
 * installed content type - that is the only place the whole set is visible.
 */
export const resolveContentIndexes = ({
  contentTypeId,
  declared,
  fields,
  publication = false,
  tableName,
  thread = false,
  trash = false,
  visibility = false,
}: {
  contentTypeId: string;
  declared: readonly ContentIndexConfig[];
  fields: ContentFieldMap;
  publication?: boolean;
  tableName: string;
  thread?: boolean;
  trash?: boolean;
  visibility?: boolean;
}): ResolvedContentIndex[] => {
  const seenNames = new Set<string>();
  const bySignature = new Map<string, ResolvedContentIndex>();

  for (const index of declared) {
    assertDeclaredIndex(contentTypeId, index);

    const signature = signatureOf(index.on);
    if (bySignature.has(signature)) {
      throw new ContentEngineError(
        `Two indexes are declared on the same columns [${index.on.join(", ")}]. Remove one of them.`,
        { contentTypeId },
      );
    }
    bySignature.set(signature, named(tableName, index));

    if (index.name === undefined) continue;
    if (seenNames.has(index.name)) {
      throw new ContentEngineError(
        `Index name "${index.name}" is declared twice.`,
        { contentTypeId },
      );
    }
    seenNames.add(index.name);
  }

  // Keep the first name but retain uniqueness from any matching field.
  const add = (on: string[], unique = false) => {
    const signature = signatureOf(on);
    const existing = bySignature.get(signature);
    if (existing) existing.unique ||= unique;
    else bySignature.set(signature, named(tableName, { on, unique }));
  };

  // Collect in one pass, then emit in the same precedence order as declared above.
  const references: string[] = [];
  const containers: string[] = [];
  for (const [name, field] of Object.entries(fields)) {
    if (
      field.kind === "slug" ||
      (field.kind === "text" && field.unique === true)
    ) {
      add([name], true);
    } else if (
      field.kind === "file" ||
      field.kind === "relation" ||
      field.kind === "user"
    ) {
      // Postgres does not index the child side of a foreign key automatically.
      references.push(name);
    } else if (field.kind === "container") containers.push(name);
  }
  for (const name of references) add([name]);
  for (const name of containers)
    add(publication ? [name, "publishedAt"] : [name]);
  for (const name of CONTENT_SYSTEM_FIELDS) if (name !== "id") add([name]);
  if (publication) add(["status", "publishedAt"]);
  if (visibility) add(["hiddenBy"]);
  if (thread) add(["deletedBy"]);
  // The bin lists by trash time and the retention worker scans by expiry.
  if (trash) {
    add(["trashedAt"]);
    add(["trashExpiresAt"]);
    add(["trashedBy"]);
  }

  return checkIndexNames(contentTypeId, [...bySignature.values()], "Indexes");
};
