import type { Context } from "hono";

import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import { z } from "zod";

import { core_files } from "@/database/files";
import { parseImageDimensions, sanitizeFolder } from "@/lib/api/upload";

type StoredFileDatabase = Omit<Context["var"]["db"], "$client">;

/** The call itself is wrong. `field` is the key it is about. */
export class StoredFileQueryError extends Error {
  constructor(
    code: "invalid" | "transaction_required",
    message: string,
    field: null | string = null,
  ) {
    super(message);
    this.name = "StoredFileQueryError";
    this.code = code;
    this.field = field;
  }

  readonly code: "invalid" | "transaction_required";
  readonly field: null | string;
}

/** Text the caller stored in `metadata` when it uploaded the file. */
export interface StoredFileMarker {
  /** Your own key, such as `archiveFile`. */
  key: string;
  /** Unique per upload, 8 to 255 characters. */
  value: string;
}

/**
 * One file, and what it has to be. Everything stated is compared with the
 * `core_files` row, so nothing is taken on trust.
 */
export interface StoredFileQuery {
  /** Its `core_files` id, or the marker it was uploaded with. */
  find: { id: number } | { marker: StoredFileMarker };
  /** The `folder` it was uploaded to. */
  folder: string;
  /**
   * Hash of the stored bytes as hex. Re-encoding an image changes it: upload
   * with `keepFormat` to know it beforehand.
   */
  sha256?: string;
  /** Bytes stored. */
  size?: number;
  /** The uploader on record, or `null` for a file nobody owns. */
  userId: null | number;
  visibility: "private" | "public";
}

/** What `core_files` says about a file. */
export interface StoredFile {
  createdAt: Date;
  /** Pixel size, when it was read at upload. */
  dimensions: null | { height: number; width: number };
  folder: string;
  id: number;
  /** For `c.get("storage").openFile()`. Never log it or show it to anybody. */
  key: string;
  /** Checked against the bytes for an image, declared by the uploader otherwise. */
  mimeType: null | string;
  name: string;
  pluginId: null | string;
  sha256: null | string;
  size: number;
  userId: null | number;
  visibility: "private" | "public";
}

/**
 * - `found`: exactly one file, and it is everything the query says.
 * - `absent`: no such row. An upload that stopped halfway can still have left
 *   an object: see {@link listUnclaimedPrivateObjects}.
 * - `ambiguous`: several files carry the marker. `fileIds` holds the first 10.
 * - `mismatch`: the file differs in `fields`. Don't use it.
 * - `unreadable`: only with `checkObject`. The storage gave no object, or
 *   other bytes than the row says. Adapters answer the same while the storage
 *   is down, so ask again before you call it lost.
 */
export type StoredFileResult =
  | {
      fields: ("folder" | "sha256" | "size" | "userId" | "visibility")[];
      fileId: number;
      status: "mismatch";
    }
  | { file: StoredFile; status: "found" }
  | { fileId: number; reason: "changed" | "missing"; status: "unreadable" }
  | { fileIds: number[]; status: "ambiguous" }
  | { status: "absent" };

const AMBIGUOUS_MAX = 10;

const metadataKey = z.string().regex(/^[A-Za-z][\w-]{0,63}$/);
const folderName = z
  .string()
  .max(255)
  .refine(folder => {
    try {
      return sanitizeFolder(folder) === folder;
    } catch {
      return false;
    }
  }, "isn't a storage folder");

const querySchema = z.strictObject({
  find: z.union([
    z.strictObject({ id: z.number().int().positive().max(2_147_483_647) }),
    z.strictObject({
      marker: z.strictObject({
        key: metadataKey,
        value: z.string().min(8).max(255),
      }),
    }),
  ]),
  folder: folderName,
  sha256: z
    .string()
    .regex(/^[\da-f]{64}$/)
    .optional(),
  size: z.number().int().min(0).optional(),
  userId: z.number().int().positive().nullable(),
  visibility: z.enum(["private", "public"]),
});

const parseInput = <T>(schema: z.ZodType<T>, input: T): T => {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;

  const [issue] = parsed.error.issues;
  const field = issue.path.map(String).join(".") || null;
  // The issue's own words never quote the value.
  throw new StoredFileQueryError(
    "invalid",
    `${field === null ? "The query" : `"${field}"`}: ${issue.message}`,
    field,
  );
};

const metadataText = (key: string) =>
  sql`${core_files.metadata}->>${key}::text`;

/** Hashes in pieces, so a large file never sits in memory. */
const checkStoredObject = async (
  c: Context,
  file: StoredFile,
): Promise<"changed" | "missing" | null> => {
  const object = await c
    .get("storage")
    .openFile({ key: file.key, visibility: file.visibility })
    // A storage that is down answers like a missing object.
    .catch(() => null);
  if (!object) return "missing";

  const hash = createHash("sha256");
  const reader = object.body.getReader();
  let size = 0;
  try {
    for (;;) {
      // Each piece follows the one before.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > file.size) {
        await reader.cancel();

        return "changed";
      }
      hash.update(value);
    }
  } catch {
    return "missing";
  } finally {
    reader.releaseLock();
  }

  return size === file.size &&
    (file.sha256 === null || hash.digest("hex") === file.sha256)
    ? null
    : "changed";
};

/**
 * Finds one known file in `core_files` and checks that it is the one you mean:
 * after an upload whose answer got lost, or before you use a file id from your
 * own map. For trusted server code such as an import: it checks no permission.
 * Server-only.
 *
 * It answers for one file and never lists any. It changes nothing, deletes
 * nothing and makes no URL. A file of another folder, uploader or visibility
 * is a `mismatch`, so somebody else's file, or a private one, is never handed
 * out as yours.
 *
 * With `tx`, the row stays locked until your transaction ends: nobody can
 * delete the file or change its owner, folder or visibility meanwhile, so you
 * may reference it in that transaction. Without `tx` it says what was true a
 * moment ago.
 *
 * `checkObject` also reads the object and compares size and hash. That can take
 * long, so do it outside your transaction. It doesn't say that nobody uses the
 * file, or what an image really shows.
 *
 * A search by marker reads the whole `core_files` table. Use it to recover, not
 * for every file of a run.
 *
 * @throws {StoredFileQueryError} When the query is malformed, or `tx` is the
 * database. Nothing was read.
 *
 * @example
 * ```ts
 * import { findStoredFile } from "@vitnode/api/models/storage/stored-files";
 *
 * const result = await findStoredFile(
 *   c,
 *   {
 *     find: { marker: { key: "archiveFile", value: transferToken } },
 *     folder: "archive",
 *     sha256,
 *     userId: null,
 *     visibility: "private",
 *   },
 *   { checkObject: true },
 * );
 * if (result.status === "found") await remember(sourceId, result.file.id);
 * else if (result.status === "absent") await uploadAgain(sourceId);
 * else report(sourceId, result.status);
 * ```
 */
export const findStoredFile = async (
  c: Context,
  query: StoredFileQuery,
  {
    checkObject = false,
    tx,
  }: {
    /** Also read the stored object. Defaults to `false`. */
    checkObject?: boolean;
    tx?: StoredFileDatabase;
  } = {},
): Promise<StoredFileResult> => {
  const { find, ...wanted } = parseInput(querySchema, query);
  if (tx && !("rollback" in tx)) {
    throw new StoredFileQueryError(
      "transaction_required",
      "Pass the transaction, not the database.",
    );
  }

  const select = (tx ?? c.get("db"))
    .select({
      createdAt: core_files.createdAt,
      folder: core_files.folder,
      id: core_files.id,
      key: core_files.key,
      metadata: core_files.metadata,
      mimeType: core_files.mimeType,
      name: core_files.name,
      pluginId: core_files.pluginId,
      sha256: core_files.fingerprint,
      size: core_files.size,
      userId: core_files.userId,
      visibility: core_files.visibility,
    })
    .from(core_files)
    .where(
      "id" in find
        ? eq(core_files.id, find.id)
        : eq(metadataText(find.marker.key), find.marker.value),
    )
    .orderBy(core_files.id)
    .limit(AMBIGUOUS_MAX);
  // `share`, not `key share`: an update of the row has to wait as well.
  const rows = tx ? await select.for("share") : await select;

  if (rows.length === 0) return { status: "absent" };
  if (rows.length > 1) {
    return { fileIds: rows.map(({ id }) => id), status: "ambiguous" };
  }

  const { metadata, ...row } = rows[0];
  const file: StoredFile = {
    ...row,
    dimensions: parseImageDimensions(metadata),
  };
  const fields = (
    ["folder", "sha256", "size", "userId", "visibility"] as const
  ).filter(name => wanted[name] !== undefined && wanted[name] !== file[name]);
  if (fields.length > 0) {
    return { fields, fileId: file.id, status: "mismatch" };
  }

  const reason = checkObject ? await checkStoredObject(c, file) : null;

  return reason === null
    ? { file, status: "found" }
    : { fileId: file.id, reason, status: "unreadable" };
};

/** Where to look for objects of interrupted private uploads. */
export interface UnclaimedPrivateObjectsQuery {
  /** `cursor` of the page before. */
  cursor?: string;
  /** The `folder` of your uploads. Only you may upload to it. */
  folder: string;
  /** Objects to look at, 1 to 1000. Defaults to 100. */
  limit?: number;
  /**
   * The metadata key every upload of yours to `folder` has. One file there
   * without it proves that the folder isn't yours alone.
   */
  markerKey: string;
  /** `YYYY-MM` of the uploads, in the time zone of the server that stored them. */
  month: string;
}

export interface UnclaimedPrivateObject {
  /** Never log it or show it to anybody. */
  key: string;
  modifiedAt: Date | null;
  /**
   * Younger than an hour, or of unknown age: its upload may still be writing
   * the `core_files` row. Look again later.
   */
  recent: boolean;
  /** Bytes, when the storage says so. */
  size: null | number;
}

/**
 * - `listed`: objects of this page without a `core_files` row, often none.
 *   `cursor` is `null` on the last page.
 * - `shared_folder`: the folder has files without your marker, so an object in
 *   it may be somebody else's. Nothing was listed.
 * - `unsupported`: the storage adapter has no private store, or can't list it.
 *   It proves nothing about objects that were left behind.
 */
export type UnclaimedPrivateObjectsResult =
  | {
      cursor: null | string;
      objects: UnclaimedPrivateObject[];
      status: "listed";
    }
  | { reason: "no_listing" | "no_private_store"; status: "unsupported" }
  | { status: "shared_folder" };

const RECENT_MS = 60 * 60 * 1000;
const LIST_DEFAULT = 100;
const LIST_MAX = 1000;

const unclaimedSchema = z.strictObject({
  cursor: z.string().min(1).max(4096).optional(),
  folder: folderName,
  limit: z.number().int().min(1).max(LIST_MAX).optional(),
  markerKey: metadataKey,
  month: z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/, "isn't YYYY-MM"),
});

/**
 * One page of the private objects in your own upload folder that no
 * `core_files` row knows: what an upload leaves when its process dies between
 * storing the object and writing the row. For trusted server code such as an
 * import. Server-only.
 *
 * It only looks, in one folder and month, and only while every file there has
 * your marker. It deletes nothing, creates no row and makes no URL. An object
 * carries no owner and no name, so compare its bytes with your source before
 * you decide anything about it. Uploading the file again is always safe.
 *
 * An object whose file was deleted a moment ago can show up until the queue has
 * removed it.
 *
 * @throws {StoredFileQueryError} When the query is malformed.
 * @throws What the storage adapter throws, such as a missing permission to list.
 *
 * @example
 * ```ts
 * const page = await listUnclaimedPrivateObjects(c, {
 *   folder: "archive",
 *   markerKey: "archiveFile",
 *   month: "2026-12",
 * });
 * if (page.status !== "listed") report(page);
 * else report(page.objects.filter(({ recent }) => !recent).length);
 * ```
 */
export const listUnclaimedPrivateObjects = async (
  c: Context,
  query: UnclaimedPrivateObjectsQuery,
): Promise<UnclaimedPrivateObjectsResult> => {
  const {
    cursor,
    folder,
    limit = LIST_DEFAULT,
    markerKey,
    month,
  } = parseInput(unclaimedSchema, query);
  const store = c.get("core").storage?.adapter?.private;
  if (!store) return { reason: "no_private_store", status: "unsupported" };
  if (!store.list) return { reason: "no_listing", status: "unsupported" };

  const db = c.get("db");
  const [foreign] = await db
    .select({ id: core_files.id })
    .from(core_files)
    .where(and(eq(core_files.folder, folder), isNull(metadataText(markerKey))))
    .limit(1);
  if (foreign) return { status: "shared_folder" };

  const prefix = `${month.replace("-", "/")}/${folder}/`;
  const page = await store.list({
    ...(cursor === undefined ? {} : { cursor }),
    limit,
    prefix,
  });
  // `archive/scans` is a folder of its own, maybe somebody else's.
  const listed = page.objects.filter(
    ({ key }) =>
      key.startsWith(prefix) &&
      key.length > prefix.length &&
      !key.slice(prefix.length).includes("/"),
  );
  // After the listing, so a row written meanwhile still counts.
  const claimed = new Set(
    listed.length === 0
      ? []
      : (
          await db
            .select({ key: core_files.key })
            .from(core_files)
            .where(
              inArray(
                core_files.key,
                listed.map(({ key }) => key),
              ),
            )
        ).map(({ key }) => key),
  );
  const settled = Date.now() - RECENT_MS;

  return {
    cursor: page.cursor,
    objects: listed
      .filter(({ key }) => !claimed.has(key))
      .map(({ key, modifiedAt, size }) => ({
        key,
        modifiedAt: modifiedAt ?? null,
        recent: !modifiedAt || modifiedAt.getTime() > settled,
        size: size ?? null,
      })),
    status: "listed",
  };
};
