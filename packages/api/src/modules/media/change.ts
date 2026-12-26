import {
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lte,
  notExists,
  or,
} from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { ContentDatabase } from "@/content/server/service";
import type { MediaAction } from "@/lib/media-contract";

import {
  core_files as files,
  core_media_favorites as stars,
  core_media_folders as folders,
} from "@/database/files";
import { core_users } from "@/database/users";
import { mediaChangedEvent } from "@/events/files";
import { buildCron } from "@/lib/cron";
import { getFileExtension } from "@/lib/file-extension";
import { runWithConcurrency } from "@/lib/run-with-concurrency";

import { type Actor, fileScope, type MediaContext } from "./list";
import { descendants, mayChange, requireMedia, validateTree } from "./rules";
import {
  checkDestination,
  copyMedia,
  lockLibrary,
  swapVersion,
} from "./upload";
import { usageOf } from "./usage";

const unused = async (c: MediaContext, db: ContentDatabase, ids: number[]) => {
  requireMedia((await usageOf(c, ids, db)).length === 0, 409);
};
const expiry = (days: number) => new Date(Date.now() + days * 86400000);
const trashData = (days: number, restore: boolean, now = new Date()) => ({
  mediaTrashedAt: restore ? null : now,
  mediaExpiresAt: restore ? null : expiry(days),
});
const guardPurge = async (
  c: MediaContext,
  selection: { id: number; mediaTrashedAt: Date | null }[],
) => {
  const ids = selection.map(row => row.id);
  if (!ids.length) return;
  const history = await c
    .get("db")
    .select({ id: files.id, versionOf: files.mediaVersionOf })
    .from(files)
    .where(inArray(files.mediaVersionOf, ids));
  await runWithConcurrency(
    history,
    2,
    async row => {
      if (row.versionOf !== null)
        await c
          .get("storage")
          .deleteFile(row.id, { mediaVersionOf: row.versionOf });
    },
    "stop-on-error",
  );
  await runWithConcurrency(
    selection,
    2,
    async row => {
      if (row.mediaTrashedAt)
        await c
          .get("storage")
          .deleteFile(row.id, { mediaTrashedAt: row.mediaTrashedAt });
    },
    "stop-on-error",
  );
};

type FolderChange = Extract<
  MediaAction,
  { action: "createFolder" } | { folder?: boolean }
>;
const changeFolder = async (
  c: MediaContext,
  actor: Actor,
  op: FolderChange,
) => {
  const db = c.get("db");
  const ids =
    op.action === "createFolder"
      ? []
      : op.action === "rename"
        ? [op.id]
        : op.ids;
  const { policy } = actor;
  const [owner] =
    ids.length && actor.admin
      ? await db
          .select({ id: folders.userId })
          .from(folders)
          .where(eq(folders.id, ids[0]))
      : [];
  const userId = owner?.id ?? actor.id;
  const result = await db.transaction(async tx => {
    await lockLibrary(tx, userId);
    const tree = await tx
      .select()
      .from(folders)
      .where(eq(folders.userId, userId));
    const nodes = tree.filter(node => ids.includes(node.id));
    requireMedia(nodes.length === ids.length, 404);
    const inTrash = op.action === "restore" || op.action === "purge";
    requireMedia(
      nodes.every(node => !!node.trashedAt === inTrash),
      409,
    );
    const where = inArray(folders.id, ids);
    if (
      op.action === "createFolder" ||
      op.action === "move" ||
      op.action === "rename"
    ) {
      const parentId =
        op.action === "rename" ? nodes[0].parentId : (op.parentId ?? null);
      await checkDestination(tx, userId, parentId);
      const names = new Set(
        tree
          .filter(
            f => !f.trashedAt && f.parentId === parentId && !ids.includes(f.id),
          )
          .map(f => f.name),
      );
      if (op.action === "createFolder") {
        const same = tree.find(
          f => !f.trashedAt && f.parentId === parentId && f.name === op.name,
        );
        if (same) return { id: same.id };
        requireMedia(tree.length < policy.maxFolders);
        validateTree(
          [...tree, { id: -1, parentId, userId, trashedAt: null }],
          [-1],
          parentId,
          policy.maxDepth,
        );
        const [row] = await tx
          .insert(folders)
          .values({ userId, name: op.name, parentId })
          .returning({ id: folders.id });
        return { id: row.id };
      }
      if (op.action === "rename") {
        requireMedia(!names.has(op.name), 409);
        await tx.update(folders).set({ name: op.name }).where(where);
      } else {
        validateTree(tree, ids, parentId, policy.maxDepth);
        for (const node of nodes) {
          requireMedia(!names.has(node.name), 409);
          names.add(node.name);
        }
        await tx.update(folders).set({ parentId }).where(where);
      }
      return { id: ids[0] };
    }
    const all = descendants(tree, ids);
    const branches = tree.filter(f => all.includes(f.id));
    const at = new Date();
    const restore = op.action === "restore";
    if (restore) {
      for (const node of nodes) {
        if (node.parentId && !all.includes(node.parentId))
          await checkDestination(tx, userId, node.parentId);
        requireMedia(
          !tree.some(
            f =>
              !f.trashedAt &&
              f.parentId === node.parentId &&
              f.name === node.name,
          ),
          409,
        );
      }
    }
    const times = new Set(nodes.map(n => n.trashedAt?.getTime()));
    const affected = branches
      .filter(
        f =>
          op.action === "purge" ||
          (restore ? times.has(f.trashedAt?.getTime()) : !f.trashedAt),
      )
      .map(f => f.id);
    const condition = and(
      eq(files.userId, userId),
      inArray(files.mediaFolderId, affected),
      isNull(files.mediaVersionOf),
      restore
        ? inArray(
            files.mediaTrashedAt,
            nodes.map(f => f.trashedAt ?? at),
          )
        : op.action === "purge"
          ? isNotNull(files.mediaTrashedAt)
          : isNull(files.mediaTrashedAt),
    );
    const selected = await tx
      .select({ id: files.id, mediaTrashedAt: files.mediaTrashedAt })
      .from(files)
      .where(condition)
      .for("update");
    if (!restore)
      await unused(
        c,
        tx,
        selected.map(file => file.id),
      );
    if (op.action === "purge") {
      requireMedia(
        branches.every(f => !!f.trashedAt),
        409,
      );
      return { id: ids[0], purge: selected, affected };
    }
    await tx
      .update(files)
      .set(trashData(policy.trashDays, restore, at))
      .where(condition);
    await tx
      .update(folders)
      .set({
        trashedAt: restore ? null : at,
        expiresAt: restore ? null : expiry(policy.trashDays),
      })
      .where(inArray(folders.id, affected));
    return { id: ids[0] };
  });
  if (result.purge) {
    await guardPurge(c, result.purge);
    await db
      .delete(folders)
      .where(
        and(inArray(folders.id, result.affected), isNotNull(folders.trashedAt)),
      );
  }
  return result.id;
};
const applyMediaChange = async (
  c: MediaContext,
  actor: Actor,
  op: MediaAction,
): Promise<number> => {
  const { policy } = actor;
  requireMedia(mayChange(policy, op));
  if (op.action === "createFolder" || ("folder" in op && op.folder))
    return await changeFolder(c, actor, op);
  if (op.action === "duplicate")
    return await copyMedia(c, actor, op.id, op.parentId);
  const ids = "id" in op ? [op.id] : op.ids;
  const selection = await c.get("db").transaction(async tx => {
    await lockLibrary(tx, actor.id);
    const where = and(inArray(files.id, ids), fileScope(c, actor));
    const rows = await tx
      .select()
      .from(files)
      .where(where)
      .orderBy(asc(files.id))
      .for("update");
    requireMedia(rows.length === ids.length, 404);
    const trash = op.action === "restore" || op.action === "purge";
    requireMedia(
      rows.every(row => !!row.mediaTrashedAt === trash),
      409,
    );
    const first = rows[0];
    switch (op.action) {
      case "favorite":
        if (op.value)
          await tx
            .insert(stars)
            .values(ids.map(fileId => ({ userId: actor.id, fileId })))
            .onConflictDoNothing();
        else
          await tx
            .delete(stars)
            .where(and(eq(stars.userId, actor.id), inArray(stars.fileId, ids)));
        break;
      case "rename":
        requireMedia(
          getFileExtension(first.name) === getFileExtension(op.name),
          400,
        );
        await tx
          .update(files)
          .set({ name: op.name, mediaUpdatedAt: new Date() })
          .where(where);
        break;
      case "tags":
        await tx
          .update(files)
          .set({ mediaTags: [...new Set(op.tags)], mediaUpdatedAt: new Date() })
          .where(where);
        break;
      case "move":
        if (op.parentId) {
          requireMedia(
            !!first.userId && rows.every(f => f.userId === first.userId),
          );
          await checkDestination(tx, first.userId ?? actor.id, op.parentId);
        }
        await tx
          .update(files)
          .set({ mediaFolderId: op.parentId, mediaUpdatedAt: new Date() })
          .where(where);
        break;
      case "transfer": {
        requireMedia(
          actor.admin &&
            first.visibility === "public" &&
            first.metadata.library === true,
        );
        await unused(c, tx, ids);
        const [recipient] = await tx
          .select({ id: core_users.id })
          .from(core_users)
          .where(eq(core_users.id, op.userId));
        requireMedia(!!recipient, 404);
        await tx
          .update(files)
          .set({ userId: op.userId, mediaFolderId: null })
          .where(or(where, eq(files.mediaVersionOf, first.id)));
        await tx.delete(stars).where(eq(stars.fileId, first.id));
        break;
      }
      case "revert": {
        const [version] = await tx
          .select()
          .from(files)
          .where(
            and(eq(files.id, op.versionId), eq(files.mediaVersionOf, op.id)),
          )
          .for("update");
        if (!version) throw new HTTPException(404);
        await swapVersion(tx, first, version);
        break;
      }
      case "purge":
        await unused(c, tx, ids);
        return rows;
      case "restore":
      case "trash": {
        if (op.action === "trash") await unused(c, tx, ids);
        if (op.action === "restore") {
          const folderIds = rows.flatMap(row =>
            row.mediaFolderId ? [row.mediaFolderId] : [],
          );
          const [hidden] = await tx
            .select({ id: folders.id })
            .from(folders)
            .where(
              and(inArray(folders.id, folderIds), isNotNull(folders.trashedAt)),
            )
            .limit(1);
          requireMedia(!hidden, 409);
        }
        await tx
          .update(files)
          .set(trashData(policy.trashDays, op.action === "restore"))
          .where(where);
        break;
      }
    }
    return [];
  });
  await guardPurge(c, selection);
  return ids[0];
};

export const changeMedia = async (
  c: MediaContext,
  actor: Actor,
  op: MediaAction,
) => {
  const id = await applyMediaChange(c, actor, op);
  await c.get("events").emit(mediaChangedEvent, {
    action: op.action,
    folder: op.action === "createFolder" || ("folder" in op && !!op.folder),
    ids: "ids" in op ? op.ids : [id],
    userId: actor.id,
  });
  return id;
};

export const mediaRetention = buildCron({
  name: "media-retention",
  schedule: "17 * * * *",
  description:
    "Purge expired files in bounded batches, preserving active references.",
  handler: async c => {
    const db = c.get("db");
    const batch = await db
      .select({ id: files.id, mediaTrashedAt: files.mediaTrashedAt })
      .from(files)
      .where(lte(files.mediaExpiresAt, new Date()))
      .orderBy(asc(files.mediaExpiresAt))
      .limit(25);
    if (batch.length) {
      if (
        (
          await usageOf(
            c,
            batch.map(f => f.id),
          )
        ).length === 0
      )
        await guardPurge(c, batch);
      else
        await runWithConcurrency(
          batch,
          2,
          async row => {
            if ((await usageOf(c, [row.id])).length === 0)
              await guardPurge(c, [row]);
            else
              await db
                .update(files)
                .set({ mediaExpiresAt: expiry(1) })
                .where(
                  and(eq(files.id, row.id), isNotNull(files.mediaTrashedAt)),
                );
          },
          "stop-on-error",
        );
    }
    await db
      .delete(folders)
      .where(
        and(
          lte(folders.expiresAt, new Date()),
          notExists(
            db
              .select({ id: files.id })
              .from(files)
              .where(eq(files.mediaFolderId, folders.id)),
          ),
        ),
      );
  },
});
