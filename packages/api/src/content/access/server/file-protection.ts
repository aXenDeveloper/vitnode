import type { Context } from "hono";

import { and, eq, inArray, or, sql } from "drizzle-orm";

import { finishStorageWork } from "@/modules/queue/tasks/storage-recovery.task";

import type { AnyContentModel } from "../../server/model";

import { core_files } from "../../../database/files";
import { runWithConcurrency } from "../../../lib/run-with-concurrency";
import { notAttachedAsUserImage } from "../../../lib/user-images";
import {
  fileSources,
  jsonbColumnsOf,
  rewriteFileDocuments,
} from "../../server/file-documents";
import { contentPrivateAdminFileUrl } from "./files";
import { contentModelsInAccessFamily } from "./invalidate";

/** How many files one protect request moves, so a big install takes several. */
export const CONTENT_ACCESS_PROTECT_BATCH = 100;

/** Every file referenced by a file field or rich text. */
const fileIdsOfModels = async (
  c: Context,
  models: AnyContentModel[],
): Promise<Set<number>> => {
  const db = c.get("db");
  const ids = new Set<number>();
  const add = (value: unknown) => {
    const id = Number(value);
    if (Number.isInteger(id) && id > 0) ids.add(id);
  };
  for (const { table, files } of models.flatMap(model =>
    fileSources(model, true),
  )) {
    for (const column of files ?? []) {
      // Each reads a whole table: one at a time keeps the pool free.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      const rows = await db.selectDistinct({ id: column }).from(table);
      for (const row of rows) add(row.id);
    }
    for (const column of jsonbColumnsOf(table)) {
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      const rows = await db
        .selectDistinct({
          id: sql<unknown>`jsonb_path_query(${column}, '$.**.attrs.fileId')`,
        })
        .from(table);
      for (const row of rows) add(row.id);
    }
  }

  return ids;
};

// One bound parameter even if a family exceeds PostgreSQL's parameter limit.
const matchesFiles = (ids: Set<number>) =>
  sql`${core_files.id} = ANY(${`{${[...ids].join(",")}}`}::integer[])`;

export interface ContentAccessFileStatus {
  /** Files already in the private store, served only through access checks. */
  private: number;
  /** Files that still have a public URL anybody holding it can open. */
  public: number;
}

/**
 * How many files the content of one access family references, by where they
 * are stored. A scope is only as private as its files: a public one stays
 * reachable by URL whatever the rules say. Server-only.
 */
export const contentAccessFileStatus = async (
  c: Context,
  familyId: string,
): Promise<ContentAccessFileStatus> => {
  const ids = await fileIdsOfModels(
    c,
    contentModelsInAccessFamily(c, familyId),
  );
  if (!ids.size) return { private: 0, public: 0 };

  const [counts] = await c
    .get("db")
    .select({
      private:
        sql<number>`count(*) filter (where ${core_files.visibility} = 'private')`.mapWith(
          Number,
        ),
      public:
        sql<number>`count(*) filter (where ${core_files.visibility} = 'public')`.mapWith(
          Number,
        ),
    })
    .from(core_files)
    .where(matchesFiles(ids));

  return counts;
};

const eligibleFiles = async (c: Context, inside: AnyContentModel[]) => {
  const ids = await fileIdsOfModels(c, inside);
  const movable = new Set<number>();
  if (!ids.size) return { movable, shared: 0 };

  const db = c.get("db");
  const candidates = await db
    .select({ id: core_files.id })
    .from(core_files)
    .where(
      and(
        eq(core_files.visibility, "public"),
        matchesFiles(ids),
        or(
          sql`jsonb_typeof(${core_files.metadata}->'contentTypeId') IS DISTINCT FROM 'string'`,
          inArray(
            sql`${core_files.metadata}->>'contentTypeId'`,
            inside.map(model => model.definition.id),
          ),
        ),
        notAttachedAsUserImage(db),
      ),
    );
  for (const { id } of candidates) movable.add(id);
  const members = new Set(inside);
  for (const { model } of c.get("core")?.contentModels ?? []) {
    if (!movable.size) break;
    if (members.has(model)) continue;
    for (const id of await fileIdsOfModels(c, [model])) movable.delete(id);
  }
  return { movable, shared: candidates.length - movable.size };
};

const rewriteMovedFiles = async (
  c: Context,
  inside: AnyContentModel[],
  moved: Set<number>,
): Promise<void> => {
  if (moved.size)
    await rewriteFileDocuments(
      c,
      inside
        .flatMap(model => fileSources(model))
        .map(({ table }) => ({ table })),
      [...moved],
      id =>
        moved.has(id) ? { src: contentPrivateAdminFileUrl(id) } : undefined,
    );
};

/** Recheck sharing and profile images before resuming an interrupted copy. */
export const resumeFileProtection = async (
  c: Context,
  familyId: string,
  id: number,
  needsCopy: boolean,
  transfer: () => Promise<void>,
) => {
  const inside = contentModelsInAccessFamily(c, familyId);
  if (needsCopy && !(await eligibleFiles(c, inside)).movable.has(id)) return;
  await transfer();
  await rewriteMovedFiles(c, inside, new Set([id]));
};

/**
 * Moves the family's public files into the private store, a batch at a time.
 * A file is moved only when nothing outside the family references it: one
 * that public content elsewhere also shows cannot become confidential, so it
 * is left alone and counted in `shared` - re-upload it where it should be
 * private. Nothing private is ever made public. Server-only.
 */
export const protectContentAccessFiles = async (
  c: Context,
  familyId: string,
): Promise<{ moved: number; remaining: number; shared: number }> => {
  const inside = contentModelsInAccessFamily(c, familyId);
  const { movable, shared } = await eligibleFiles(c, inside);
  const batch = movable.values().take(CONTENT_ACCESS_PROTECT_BATCH).toArray();
  const storage = c.get("storage");
  const moved = new Set<number>();
  const tasks: number[] = [];
  try {
    // Each copy buffers a whole file. Keep only one in memory at a time.
    await runWithConcurrency(batch, 1, async id => {
      if ((await storage.makeFilePrivate(id, { familyId, tasks })) === "moved")
        moved.add(id);
    });
  } finally {
    // Committed moves need their new staff URLs even if a later copy fails.
    await rewriteMovedFiles(c, inside, moved);
    await finishStorageWork(c, tasks);
  }
  return { moved: moved.size, remaining: movable.size - batch.length, shared };
};
