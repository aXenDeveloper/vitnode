import type { PgTable } from "drizzle-orm/pg-core";

import { getTableName, sql } from "drizzle-orm";
import { randomInt } from "node:crypto";

import type { ContentId } from "../ids";
import type { ContentFieldMap } from "../types";
import type { ContentDatabase } from "./service";

import {
  CONTENT_GENERATED_SLUG_LENGTH,
  CONTENT_SLUG_DEFAULT_LENGTH,
} from "../const";
import { ContentEngineError, ContentInputError } from "../errors";
import { slugify } from "../slug";

const GENERATED_SLUG_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/** A random, URL-safe, lowercase token - the slug of a record with no title. */
export const generateContentSlug = (
  maxLength: number = CONTENT_SLUG_DEFAULT_LENGTH,
): string =>
  Array.from(
    { length: Math.min(CONTENT_GENERATED_SLUG_LENGTH, maxLength) },
    () => GENERATED_SLUG_ALPHABET[randomInt(GENERATED_SLUG_ALPHABET.length)],
  ).join("");

/**
 * `(42, "hello-world")` -> `"42-hello-world"`: the stored value of an
 * `idPrefix` slug. A leading `42-` already on `slug` is dropped first, so
 * re-saving the stored value never stacks prefixes, and a slug with nothing
 * left after the prefix is the id alone - a title with no Latin letters still
 * gets an address.
 */
export const contentIdPrefixedSlug = (
  id: ContentId,
  slug: string,
  maxLength: number = CONTENT_SLUG_DEFAULT_LENGTH,
): string => {
  const prefix = `${id}-`;
  const rest =
    slug === String(id)
      ? ""
      : slug.startsWith(prefix)
        ? slug.slice(prefix.length)
        : slug;
  // Never negative: `slice(0, -n)` would keep most of the title, not none of it.
  const body = slugify(rest, Math.max(0, maxLength - prefix.length));

  return body === "" ? String(id) : `${prefix}${body}`;
};

/**
 * The record id of an `idPrefix` slug - `"42-hello"` and `"42"` give `"42"` -
 * or `null` when the value does not start with digits followed by `-` or its
 * end. A string, so the caller validates it against its own `idStrategy`.
 */
export const contentIdOfPrefixedSlug = (slug: string): null | string =>
  /^([1-9][0-9]{0,18})(?:-|$)/.exec(slug)?.[1] ?? null;

/** Whether any slug in `fields` is stored with its record's id in front. */
export const hasIdPrefixedSlug = (fields: ContentFieldMap): boolean =>
  Object.values(fields).some(
    fieldValue => fieldValue.kind === "slug" && fieldValue.idPrefix === true,
  );

/**
 * Draws the next value of the table's `id` sequence, so a create can write an
 * `idPrefix` slug in the same `INSERT` as the row. Inserting first and fixing
 * the slug after would briefly store an unprefixed slug, which may already
 * belong to another record.
 */
export const reserveContentId = async (
  db: ContentDatabase,
  table: PgTable,
): Promise<unknown> => {
  const rows = await db.execute<{ id: number | string }>(
    sql`SELECT nextval(pg_get_serial_sequence(${getTableName(table)}, 'id')) AS id`,
  );

  return [...rows][0]?.id ?? null;
};

/** The record a slug write belongs to - needed by `idPrefix` slugs only. */
export interface ContentSlugWriteOptions {
  id?: ContentId | null;
}

interface SlugFieldConfig {
  /** Minted on create when the payload omits it. */
  generated: boolean;
  /** Stored as `{id}-{slug}`. */
  idPrefix: boolean;
  maxLength: number;
  name: string;
  /** Field the value is derived from when a create payload omits the slug. */
  source: string | undefined;
}

const slugFieldsOf = (fields: ContentFieldMap): SlugFieldConfig[] => {
  const slugFields: SlugFieldConfig[] = [];

  for (const [name, fieldValue] of Object.entries(fields)) {
    if (fieldValue.kind !== "slug") continue;

    slugFields.push({
      generated: fieldValue.generated,
      idPrefix: fieldValue.idPrefix === true,
      maxLength: fieldValue.maxLength ?? CONTENT_SLUG_DEFAULT_LENGTH,
      name,
      source: fieldValue.source,
    });
  }

  return slugFields;
};

export interface ContentSlugNormalizer {
  /**
   * Fills in and normalises every slug on the way into a create. An `idPrefix`
   * slug needs the new record's `id`, so the caller reserves it first.
   */
  withCreateSlugs: (
    values: Record<string, unknown>,
    options?: ContentSlugWriteOptions,
  ) => Record<string, unknown>;
  /** Normalises the slugs a patch actually names, and only those. */
  withUpdateSlugs: (
    patch: Record<string, unknown>,
    options?: ContentSlugWriteOptions,
  ) => Record<string, unknown>;
}

export const createSlugNormalizer = (
  contentTypeId: string,
  fields: ContentFieldMap,
): ContentSlugNormalizer => {
  const slugFields = slugFieldsOf(fields);

  const toSlug = (
    slugField: SlugFieldConfig,
    value: string,
    derived: boolean,
    { id }: ContentSlugWriteOptions = {},
  ): string => {
    if (slugField.idPrefix) {
      if (id === undefined || id === null) {
        throw new ContentEngineError(
          `Slug field "${slugField.name}" is \`idPrefix: true\`, but it was written without the record id.`,
          { contentTypeId },
        );
      }

      return contentIdPrefixedSlug(id, value, slugField.maxLength);
    }

    const slug = slugify(value, slugField.maxLength);
    if (slug !== "") return slug;

    throw new ContentInputError(
      derived
        ? `Could not derive "${slugField.name}" from "${slugField.source}". Send "${slugField.name}" explicitly.`
        : `Field "${slugField.name}" normalises to an empty slug. Use at least one letter or digit.`,
      { contentTypeId },
    );
  };

  return {
    withCreateSlugs: (values, options) => {
      if (slugFields.length === 0) return values;

      const next = { ...values };

      for (const slugField of slugFields) {
        const supplied = next[slugField.name];

        // A supplied value is normalised rather than trusted, so the same rules
        // apply whether the slug came from the caller or from the source field.
        if (typeof supplied === "string") {
          next[slugField.name] = toSlug(slugField, supplied, false, options);
          continue;
        }

        if (slugField.generated) {
          next[slugField.name] = generateContentSlug(slugField.maxLength);
          continue;
        }

        // `assertSlugSources` guarantees a source exists whenever the create
        // schema lets the value be omitted, so this is the derived branch.
        const source = slugField.source ?? "";
        const from = next[source];

        next[slugField.name] = toSlug(
          slugField,
          typeof from === "string" ? from : "",
          true,
          options,
        );
      }

      return next;
    },

    withUpdateSlugs: (patch, options) => {
      if (slugFields.length === 0) return patch;

      const next = { ...patch };

      // A slug is never re-derived here: editing the title of a published
      // article must not silently move its URL and 404 every link to it.
      // Sending the slug is the only way to change it.
      for (const slugField of slugFields) {
        const supplied = next[slugField.name];
        if (typeof supplied !== "string") continue;

        next[slugField.name] = toSlug(slugField, supplied, false, options);
      }

      return next;
    },
  };
};
