import type { PgTable } from "drizzle-orm/pg-core";

import { arrayOverlaps, inArray, or, sql, type SQL } from "drizzle-orm";

import type { ContentDatabase } from "@/content/server/service";

import {
  fileSources,
  jsonbColumnsOf,
  referencesFile,
} from "@/content/server/file-documents";
import { contentDefinitionOf } from "@/content/server/model";
import { expireContentReads } from "@/content/server/page-cache";
import {
  core_content_file_refs,
  core_content_revisions,
} from "@/database/content";
import { core_content_documents } from "@/database/content-documents";
import { core_content_drafts } from "@/database/content-drafts";
import { core_users } from "@/database/users";

import type { MediaContext } from "./list";

const matchesSource = (
  source: ReturnType<typeof fileSources>[number],
  ids: number[],
) =>
  or(
    ...(source.files ?? []).map(column => inArray(column, ids)),
    ...jsonbColumnsOf(source.table).map(column => referencesFile(column, ids)),
  );

/** Refresh only content pages that refer to the replaced object. */
export const expireMediaReads = async (c: MediaContext, id: number) => {
  for (const { model } of c.get("core").contentModels ?? []) {
    const records = new Set<string>();
    for (const source of fileSources(model, true)) {
      const match = matchesSource(source, [id]);
      if (!match || !source.itemId) continue;
      const rows = await c
        .get("db")
        .select({ id: sql<string>`${source.itemId}::text` })
        .from(source.table)
        .where(match);
      for (const row of rows) records.add(row.id);
    }
    if (records.size)
      await expireContentReads(c, contentDefinitionOf(model), {
        ids: [...records],
        mode: "hard",
        reason: "media replacement",
      });
  }
};

/** One round trip per selection, never one per asset. Deliberately omit titles and IDs of potentially restricted records. */
export const usageOf = async (
  c: MediaContext,
  ids: number[],
  db: ContentDatabase = c.get("db"),
): Promise<string[]> => {
  if (!ids.length) return [];
  const queries: SQL[] = [];
  const add = (name: string, table: PgTable, where: SQL | undefined) => {
    if (where)
      queries.push(
        sql`select ${name}::text as source where exists(select 1 from ${table} where ${where})`,
      );
  };
  add(
    "profile",
    core_users,
    or(inArray(core_users.avatarId, ids), inArray(core_users.coverId, ids)),
  );
  add(
    "revision",
    core_content_file_refs,
    inArray(core_content_file_refs.fileId, ids),
  );
  add(
    "revision",
    core_content_revisions,
    referencesFile(core_content_revisions.snapshot, ids),
  );
  add(
    "draft",
    core_content_drafts,
    referencesFile(core_content_drafts.values, ids),
  );
  add(
    "document",
    core_content_documents,
    arrayOverlaps(core_content_documents.fileIds, ids),
  );
  for (const { model } of c.get("core").contentModels ?? []) {
    for (const source of fileSources(model, true)) {
      add(
        contentDefinitionOf(model).id,
        source.table,
        matchesSource(source, ids),
      );
    }
  }
  const rows = await db.execute<{ source: string }>(
    sql.join(queries, sql` union `),
  );
  return [...rows].map(row => row.source);
};
