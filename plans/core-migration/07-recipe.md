# 07 — Working call sequence

Handoff of job 07 for jobs 08 and 09. Everything here is host code: nothing in it is shipped by the framework. It was type-checked against the built packages and run with the real forum plugin on an in-memory database. What was and wasn't proven is in [progress.md](progress.md).

## The importer

```ts
import type { ServerContext } from "@vitnode/api/server-context";

import { contentIdKey, parseContentIdOf } from "@vitnode/api/content";
import {
  bindContentAttachment,
  CONTENT_SYSTEM_ACTOR,
  type ContentDatabase,
  type ContentHistoricalMaintenance,
  type ContentHistoricalState,
  dispatchContentHistoricalMaintenance,
  resolveContentAttachmentNode,
  setContentHistoricalAttribution,
} from "@vitnode/api/content/server";
import { pgErrorCode } from "@vitnode/api/lib/api/pg-error";
import { commentContent } from "@vitnode/forum/database/comments";
import { topicContent } from "@vitnode/forum/database/topics";
import { eq, inArray } from "drizzle-orm";
import { camelCase } from "drizzle-orm/pg-core";

const pluginId = "@vitnode/forum";

// The host's own tables and migration. One row per source record.
export const archive_records = camelCase.table.withRLS(
  "archive_records",
  t => ({
    key: t.varchar({ length: 100 }).primaryKey(), // "topic:12", "reply:812"
    targetId: t.varchar({ length: 64 }), // empty only inside the claiming transaction
    taskId: t.integer(),
    refusedFiles: t.varchar({ length: 255 }).array(), // why a file was left out, for the report
  }),
);
export const archive_progress = camelCase.table.withRLS(
  "archive_progress",
  t => ({
    stream: t.varchar({ length: 50 }).primaryKey(),
    position: t.integer().notNull(),
  }),
);

export interface SourceRecord {
  /** A member's id, or the guest's name. */
  author: number | { name: string; type: "guest" };
  /** Target `core_files` ids, stored privately before this step. */
  files: number[];
  /** Stable and unique in the source. */
  key: string;
  /** Place in the source order: a topic before its replies, a parent before its answers. */
  position: number;
  state: ContentHistoricalState;
  text: string;
  thread:
    | { forum: number; title: string }
    | { parent: null | string; topic: string };
}
export interface Source {
  /** At most `limit` records after `position`, in order. */
  after: (position: number, limit: number) => Promise<SourceRecord[]>;
  stream: string;
}
export interface CommittedUnit {
  created: { key: string; targetId: string }[];
  position: number;
}

const importUnit = async (
  c: ServerContext,
  tx: ContentDatabase,
  { stream, unit }: { stream: string; unit: SourceRecord[] },
  signal: AbortSignal,
): Promise<CommittedUnit> => {
  const topics = topicContent.editorialService?.(c, { pluginId });
  const comments = commentContent.editorialService?.(c, { pluginId });
  if (!topics || !comments)
    throw new Error("The forum has no editorial service.");

  // 1. Claim. Another importer that holds a key is waited for here.
  const claimed = new Set(
    (
      await tx
        .insert(archive_records)
        .values(
          unit
            .map(({ key }) => ({ key }))
            .sort((a, b) => (a.key < b.key ? -1 : 1)),
        )
        .onConflictDoNothing()
        .returning({ key: archive_records.key })
    ).map(({ key }) => key),
  );

  // 2. One read for every topic and parent of the unit.
  const named = unit.flatMap(({ thread }) =>
    "topic" in thread
      ? [thread.topic, ...(thread.parent ? [thread.parent] : [])]
      : [],
  );
  const targets = new Map(
    named.length === 0
      ? []
      : (
          await tx
            .select({
              key: archive_records.key,
              targetId: archive_records.targetId,
            })
            .from(archive_records)
            .where(inArray(archive_records.key, [...new Set(named)]))
        ).map(row => [row.key, row.targetId] as const),
  );
  const target = <T extends { idStrategy: "bigint" | "serial" | "uuid" }>(
    definition: T,
    key: string,
  ) => {
    const id = parseContentIdOf(definition, targets.get(key));
    if (id === null) throw new Error(`${key} has to be imported first.`);

    return id;
  };

  const created: {
    key: string;
    maintenance: ContentHistoricalMaintenance;
    refusedFiles: string[];
  }[] = [];
  for (const { author, files, key, state, text, thread } of unit) {
    // Imported before. Members may have edited it since, so it stays as it is.
    if (!claimed.delete(key)) continue;
    signal.throwIfAborted();

    // 3. Only files that can be confirmed get a node. The others leave a note.
    const attachments = [];
    const refusedFiles: string[] = [];
    for (const fileId of files) {
      const found = await resolveContentAttachmentNode(c, tx, fileId);
      if (found.status === "ready") attachments.push(found.node);
      else {
        refusedFiles.push(`${fileId}: ${found.code}`);
        attachments.push(paragraph("[Attachment not available]"));
      }
    }
    const values = {
      author: typeof author === "number" ? author : null,
      body: {
        content: [paragraph(text), ...attachments],
        type: "doc" as const,
      },
    };
    const options = { actor: CONTENT_SYSTEM_ACTOR, state, tx };
    const { maintenance, row } =
      "topic" in thread
        ? await comments.createHistorical(
            {
              ...values,
              parent:
                thread.parent === null
                  ? null
                  : target(commentContent.definition, thread.parent),
              topic: target(topicContent.definition, thread.topic),
            },
            options,
          )
        : await topics.createHistorical({ ...values, ...thread }, options);

    // 4. Who wrote it, and its files. A conflict rolls the unit back.
    const { contentTypeId } = maintenance;
    if (typeof author !== "number") {
      const result = await setContentHistoricalAttribution(
        c,
        tx,
        { contentTypeId, field: "author", itemId: row.id },
        author,
      );
      if (result.status === "conflict")
        throw new Error(`${key}: ${result.reason}`);
    }
    for (const node of attachments) {
      if (node.type !== "attachment") continue;
      const result = await bindContentAttachment(
        c,
        tx,
        { contentTypeId, field: "body", itemId: row.id },
        node.attrs.fileId,
      );
      if (result.status === "conflict")
        throw new Error(`${key}: ${result.reason}`);
    }
    targets.set(key, contentIdKey(row.id));
    created.push({ key, maintenance, refusedFiles });
  }

  // 5. Maintenance, mapping and checkpoint commit with the records.
  const tasks = await dispatchContentHistoricalMaintenance(
    c,
    created.map(({ maintenance }) => maintenance),
    { tx },
  );
  const taskOf = new Map(
    tasks.flatMap(({ items, taskId }) =>
      items.map(item => [item, taskId] as const),
    ),
  );
  for (const { key, maintenance, refusedFiles } of created) {
    await tx
      .update(archive_records)
      .set({
        refusedFiles,
        targetId: maintenance.itemId,
        taskId: taskOf.get(maintenance) ?? null,
      })
      .where(eq(archive_records.key, key));
  }
  const position = unit[unit.length - 1].position;
  await tx
    .insert(archive_progress)
    .values({ position, stream })
    .onConflictDoUpdate({ set: { position }, target: archive_progress.stream });

  return {
    created: created.map(({ key, maintenance }) => ({
      key,
      targetId: maintenance.itemId,
    })),
    position,
  };
};

const paragraph = (text: string) => ({
  content: [{ text, type: "text" as const }],
  type: "paragraph" as const,
});

/** Serialization failure and deadlock: PostgreSQL rolled back, the same work may succeed. */
const REPEATABLE = new Set(["40001", "40P01"]);

/** Up to `units` units, one after another. `false` when the source is finished. */
export const importUnits = async (
  c: ServerContext,
  source: Source,
  {
    onCommitted,
    signal,
    size,
    units,
  }: {
    onCommitted: (unit: CommittedUnit) => Promise<void> | void;
    signal: AbortSignal;
    /** Records per transaction, 100 at most. */
    size: number;
    units: number;
  },
): Promise<boolean> => {
  for (let count = 0; count < units; count++) {
    signal.throwIfAborted();
    const [progress] = await c
      .get("db")
      .select({ position: archive_progress.position })
      .from(archive_progress)
      .where(eq(archive_progress.stream, source.stream));
    const unit = await source.after(progress?.position ?? 0, size);
    if (unit.length === 0) return false;

    for (let attempt = 1; ; attempt++) {
      let committed: CommittedUnit;
      try {
        committed = await c
          .get("db")
          .transaction(
            async tx =>
              await importUnit(c, tx, { stream: source.stream, unit }, signal),
          );
      } catch (error) {
        if (attempt < 5 && REPEATABLE.has(pgErrorCode(error) ?? "")) continue;
        throw error;
      }
      // Only now is it done. The next unit isn't read before this returns.
      await onCommitted(committed);
      break;
    }
  }

  return true;
};
```

## The script

```ts
import { closeDatabase } from "@vitnode/api/lib/close-database";
import { withServerContext } from "@vitnode/api/server-context";

import { importUnits, type Source } from "./recipe.ts";
import { vitNodeApiConfig } from "./vitnode.api.config.ts";

declare const source: Source; // yours

const stop = new AbortController();
process.once("SIGINT", () => stop.abort());

try {
  let more = true;
  while (more) {
    more = await withServerContext(
      vitNodeApiConfig,
      async c =>
        await importUnits(c, source, {
          onCommitted: ({ created, position }) => {
            console.log(`Stored up to ${position}: ${created.length} new`);
          },
          signal: stop.signal,
          size: 50,
          units: 20,
        }),
    );
  }
} finally {
  await closeDatabase(vitNodeApiConfig.dbProvider);
}
```

## What it relies on

- **The unit** is one database transaction with at most 100 records, the size of one maintenance task. A thread that fits is atomic: topic, replies, names, confirmed files, mapping, checkpoint and maintenance. A longer thread continues in later units, which find the topic and the parents in the mapping.
- **The claim** is the primary key of `archive_records`. In PostgreSQL an insert with `ON CONFLICT DO NOTHING` waits for another transaction that holds the key: after its commit this importer skips the record, after its rollback it takes over. The keys are sorted, so two importers rarely deadlock. When they do, the whole transaction runs again. Use the default isolation level, `READ COMMITTED`.
- **A unique violation** can't come from the mapping, so it is a real conflict, such as a slug. It isn't repeated.
- **The checkpoint** saves reading. The mapping prevents duplicates. After losing the checkpoint, start from 0.
- **A source record never changes a stored one.** To bring in a later change from the source, compare and decide outside this loop.
- **Source order** has to put parents first. A missing one stops the run at that unit. Give threads that are imported at the same time their own streams.
- **A topic's opening post** is the topic's `body`. Don't import it as a reply too.
- **Files** go first, in a step of their own. `c.get("storage").upload({ file, folder, userId, visibility: "private" })` stores the object and commits its `core_files` row at once, outside any transaction of yours. Keep a map from source file to `core_files` id, so a repeated unit uses the same file. An object whose id was never stored in that map is left over, and yours to find.
- **The policy for files** here: one that is missing, public or without a private store becomes the text "[Attachment not available]", with the code in `refusedFiles`, and never a node. Any other problem with a file rolls the unit back. To make every file required, throw instead.
- **Afterwards**, read the `taskId`s with `contentHistoricalMaintenanceTasks` as in job 06's recipe.
