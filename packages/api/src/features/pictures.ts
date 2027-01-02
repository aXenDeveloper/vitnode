import { and, eq, inArray } from "drizzle-orm";

import { core_files } from "@/database/files";
import {
  EDITOR_IMAGE_MIME_TYPES,
  EDITOR_UPLOAD_FOLDER,
} from "@/lib/shared/editor-uploads";

import type { FeatureDb, FeatureScope } from "./context";
import type { AnyFeatureRow, ResolvedFeatureTable } from "./define";

import { FeatureError, signedIn, tableOf } from "./context";
import { columnLabel, referencesOf } from "./define";

/**
 * How an `image()` column stores an uploaded picture: the id of its file, so
 * the address is always the storage's current one, and a file that was deleted
 * or made private is not shown any more. Everything else, from `seed`, is an
 * icon name, an emoji or a path of `public/`, and is shown as it is.
 */
const STORED_FILE = /^file:(\d+)$/;

const storedFileId = (value: unknown): null | number => {
  const id = typeof value === "string" ? STORED_FILE.exec(value)?.[1] : null;

  return id ? Number(id) : null;
};

const pictureKeys = (table: ResolvedFeatureTable): string[] =>
  Object.entries(table.columns).flatMap(([key, { kind }]) =>
    kind === "image" ? [key] : [],
  );

/** The file of a row's first picture, or `null` when that was not uploaded. */
export const storedPictureOf = (
  table: ResolvedFeatureTable,
  row: AnyFeatureRow,
): null | number =>
  pictureKeys(table)
    .map(key => storedFileId(row[key]))
    .find(id => id !== null) ?? null;

/** What a file has to be to be shown to everybody who sees the row. */
const isPublicPicture = and(
  eq(core_files.visibility, "public"),
  inArray(core_files.mimeType, [...EDITOR_IMAGE_MIME_TYPES]),
);

/** Which of these files everybody may see. */
export const publicFiles = async (
  db: FeatureDb,
  ids: readonly number[],
): Promise<ReadonlySet<number>> => {
  if (ids.length === 0) return new Set();
  const found = await db
    .select({ id: core_files.id })
    .from(core_files)
    .where(and(inArray(core_files.id, [...ids]), isPublicPicture));

  return new Set(found.map(({ id }) => id));
};

/**
 * Turns the file ids of a request into what is stored. Only a public picture
 * the viewer uploaded in an editor or a form counts.
 *
 * @throws A 400 that names the field.
 */
export const claimPictures = async (
  scope: FeatureScope,
  name: string,
  values: Readonly<Record<string, unknown>>,
): Promise<Record<string, unknown>> => {
  const { table } = tableOf(scope, name);
  const wanted = pictureKeys(table).flatMap(key => {
    const id = values[key];

    return typeof id === "number" ? [{ id, key }] : [];
  });
  if (wanted.length === 0) return { ...values };
  const found = await scope.db
    .select({ id: core_files.id })
    .from(core_files)
    .where(
      and(
        inArray(
          core_files.id,
          wanted.map(({ id }) => id),
        ),
        eq(core_files.userId, signedIn(scope).id),
        eq(core_files.folder, EDITOR_UPLOAD_FOLDER),
        isPublicPicture,
      ),
    );
  const own = new Set(found.map(({ id }) => id));
  const missing = wanted.find(({ id }) => !own.has(id));
  if (missing) {
    throw new FeatureError(
      400,
      `${columnLabel(missing.key, table.columns[missing.key])}: upload the picture again.`,
      missing.key,
    );
  }

  return {
    ...values,
    ...Object.fromEntries(
      wanted.map(({ id, key }) => [key, `file:${String(id)}`]),
    ),
  };
};

const isRow = (value: unknown): value is AnyFeatureRow =>
  typeof value === "object" && value !== null && "id" in value;

const isRelation = (value: unknown): value is { items: AnyFeatureRow[] } =>
  typeof value === "object" && value !== null && "items" in value;

/** Calls `change` with every row in `row`: itself, what it refers to, and its rows. */
const mapRows = (
  scope: FeatureScope,
  name: string,
  row: AnyFeatureRow,
  change: (row: AnyFeatureRow, table: ResolvedFeatureTable) => AnyFeatureRow,
): AnyFeatureRow => {
  const { table } = tableOf(scope, name);
  const targets = new Map(
    referencesOf(table).map(({ key, table: target }) => [key, target]),
  );
  const nested = Object.entries(row).flatMap(
    ([key, value]): [string, unknown][] => {
      const target = targets.get(key);
      if (target !== undefined && isRow(value)) {
        return [[key, mapRows(scope, target, value, change)]];
      }
      if (scope.feature.tables.has(key) && isRelation(value)) {
        const items = value.items.map(item =>
          mapRows(scope, key, item, change),
        );

        return [[key, { ...value, items }]];
      }

      return [];
    },
  );

  return change({ ...row, ...Object.fromEntries(nested) }, table);
};

/** Puts the address of each uploaded picture on the rows, and on the rows in them. */
export const withPictures = async (
  scope: FeatureScope,
  name: string,
  rows: readonly AnyFeatureRow[],
): Promise<AnyFeatureRow[]> => {
  const hasPictures = [...scope.feature.tables.values()].some(
    table => pictureKeys(table).length > 0,
  );
  if (!hasPictures) return [...rows];

  const ids = new Set<number>();
  for (const row of rows) {
    mapRows(scope, name, row, (inner, table) => {
      for (const key of pictureKeys(table)) {
        const id = storedFileId(inner[key]);
        if (id !== null) ids.add(id);
      }

      return inner;
    });
  }
  if (ids.size === 0) return [...rows];

  const files = await scope.db
    .select({ id: core_files.id, key: core_files.key })
    .from(core_files)
    .where(and(inArray(core_files.id, [...ids]), isPublicPicture));
  const addresses = new Map(
    files.map(({ id, key }) => [id, scope.fileUrl(key)]),
  );

  return rows.map(row =>
    mapRows(scope, name, row, (inner, table) => ({
      ...inner,
      ...Object.fromEntries(
        pictureKeys(table).flatMap(key => {
          const id = storedFileId(inner[key]);
          if (id === null) return [];
          // Gone with its file. A required one stays text, as its type says.
          const none = table.columns[key].optional ? null : "";

          return [[key, addresses.get(id) ?? none]];
        }),
      ),
    })),
  );
};
