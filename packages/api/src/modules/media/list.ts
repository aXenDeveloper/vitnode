import type { Context } from "hono";

import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNotNull,
  isNull,
  not,
  or,
  sql,
} from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { MediaPage, MediaQuery } from "@/lib/media-contract";
import type { MediaPolicy } from "@/lib/media-policy";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import { contentPrivateAdminFileUrl } from "@/content/access/server/files";
import {
  core_files as files,
  core_media_favorites as stars,
  core_media_folders as folders,
} from "@/database/files";
import { core_users } from "@/database/users";
import { parseImageDimensions } from "@/lib/api/upload";
import { CONFIG } from "@/lib/config";
import { resolveMediaPolicy } from "@/lib/media-policy";
import { notAttachedAsUserImage } from "@/lib/user-images";

import { requireMedia } from "./rules";
import { usageOf } from "./usage";

export type MediaContext = Context<EnvVitNode>;
export interface Actor {
  id: number;
  admin: boolean;
  policy: MediaPolicy;
}
export const mediaActor = async (
  c: MediaContext,
  admin: boolean,
): Promise<Actor> => {
  const user = admin ? c.get("admin")?.user : c.get("user");
  if (!user) throw new HTTPException(admin ? 403 : 401);
  return { admin, id: user.id, policy: await resolveMediaPolicy(c, admin) };
};
const pageSize = 60;
const matchingKind = (kind: MediaQuery["kind"]) => {
  const archive = inArray(files.mimeType, [
    "application/zip",
    "application/x-zip-compressed",
    "application/gzip",
    "application/x-7z-compressed",
  ]);
  switch (kind) {
    case "audio":
    case "image":
    case "video":
      return ilike(files.mimeType, kind + "/%");
    case "archive":
      return archive;
    case "document":
      return and(
        not(archive),
        not(ilike(files.mimeType, "image/%")),
        not(ilike(files.mimeType, "video/%")),
        not(ilike(files.mimeType, "audio/%")),
      );
    default:
      return;
  }
};
export const fileScope = (c: MediaContext, actor: Actor) =>
  and(
    actor.admin ? undefined : eq(files.userId, actor.id),
    actor.admin ? undefined : notAttachedAsUserImage(c.get("db")),
    isNull(files.mediaVersionOf),
  );

/** Picker entry points are deliberately narrower than the management list. */
const pickerScope = (actor: Actor, query: MediaQuery) => {
  if (!query.picker) return;
  requireMedia(actor.policy.reuse && query.view !== "trash");
  const origin = query.contentTypeId
    ? eq(sql<string>`${files.metadata}->>'contentTypeId'`, query.contentTypeId)
    : undefined;
  return and(
    eq(files.userId, actor.id),
    or(
      eq(files.visibility, "public"),
      and(
        eq(files.visibility, "private"),
        origin ?? sql`false`,
        eq(sql<string>`${files.metadata}->>'source'`, "editor"),
      ),
    ),
    query.purpose === "editor" ? eq(files.folder, "editor") : undefined,
  );
};
export const listMedia = async (
  c: MediaContext,
  actor: Actor,
  query: MediaQuery,
): Promise<MediaPage> => {
  const { id, admin, policy } = actor;
  const db = c.get("db");
  const mine = admin && !query.picker ? undefined : eq(files.userId, id);
  const terms = query.search
    ?.split("|", 8)
    .map(value => value.trim())
    .filter(Boolean)
    .map(value => "%" + value.replace(/[\\%_]/gu, "\\$&") + "%");
  const where = and(
    fileScope(c, actor),
    pickerScope(actor, query),
    query.view === "trash"
      ? isNotNull(files.mediaTrashedAt)
      : isNull(files.mediaTrashedAt),
    query.view === "favorites" ? isNotNull(stars.fileId) : undefined,
    query.folderId
      ? eq(files.mediaFolderId, query.folderId)
      : query.view === "folder"
        ? isNull(files.mediaFolderId)
        : undefined,
    matchingKind(query.kind),
    terms?.length
      ? or(
          ...terms.flatMap(term => [
            ilike(files.name, term),
            ilike(sql`${files.mediaTags}::text`, term),
          ]),
        )
      : undefined,
  );
  const join = and(eq(stars.fileId, files.id), eq(stars.userId, id));
  const by =
    query.view === "recent"
      ? sql`coalesce(${files.mediaUpdatedAt},${files.createdAt})`
      : files[query.sort ?? "createdAt"];
  const sort = query.order === "asc" ? asc : desc;
  const [rows, [totals], tree, [used]] = await Promise.all([
    db
      .select({ file: files, owner: core_users.name, star: stars.fileId })
      .from(files)
      .leftJoin(stars, join)
      .leftJoin(core_users, eq(core_users.id, files.userId))
      .where(where)
      .orderBy(sort(by), sort(files.id))
      .limit(pageSize)
      .offset(((query.page ?? 1) - 1) * pageSize),
    db.select({ n: count() }).from(files).leftJoin(stars, join).where(where),
    db
      .select()
      .from(folders)
      .where(admin && !query.picker ? undefined : eq(folders.userId, id))
      .orderBy(asc(folders.name), asc(folders.id))
      .limit(10000),
    db
      .select({
        sum: sql<number>`coalesce(sum(${files.size}),0)`.mapWith(Number),
      })
      .from(files)
      .where(mine),
  ]);
  const url = (row: typeof files.$inferSelect) => {
    if (!c.get("core").storage?.adapter) return null;
    if (row.visibility === "public") return c.get("storage").getUrl(row.key);
    if (admin) return policy.reuse ? contentPrivateAdminFileUrl(row.id) : null;
    return (
      CONFIG.api.origin.replace(/\/$/u, "") +
      "/api/@vitnode/core/users/files/" +
      String(row.id) +
      "/download?inline=true"
    );
  };
  const visible = rows.find(({ file }) => file.id === query.detailId)?.file;
  const detail =
    visible ??
    (query.detailId
      ? (
          await db
            .select({ id: files.id })
            .from(files)
            .where(
              and(
                fileScope(c, actor),
                pickerScope(actor, query),
                eq(files.id, query.detailId),
                query.picker ? isNull(files.mediaTrashedAt) : undefined,
              ),
            )
            .limit(1)
        )[0]
      : undefined);
  const [usage, history] = await Promise.all([
    detail && policy.usage ? usageOf(c, [detail.id]) : [],
    detail && policy.versions
      ? db
          .select()
          .from(files)
          .where(eq(files.mediaVersionOf, detail.id))
          .orderBy(desc(files.mediaUpdatedAt), desc(files.id))
          .limit(50)
      : [],
  ]);
  c.header("Cache-Control", "private, no-store");
  return {
    policy,
    folders: tree.map(({ id: nameId, name, userId, parentId, trashedAt }) => ({
      id: nameId,
      userId,
      name,
      parentId,
      trashedAt: trashedAt?.toISOString() ?? null,
    })),
    usedBytes: used?.sum ?? 0,
    total: totals?.n ?? 0,
    usage,
    versions: history.map((row: typeof files.$inferSelect) => ({
      id: row.id,
      name: row.name,
      size: row.size,
      createdAt: (row.mediaUpdatedAt ?? row.createdAt).toISOString(),
      url: url(row),
    })),
    files: rows.map(({ file, owner, star }) => ({
      id: file.id,
      name: file.name,
      owner,
      userId: file.userId,
      folderId: file.mediaFolderId,
      pluginId: file.pluginId,
      mimeType: file.mimeType,
      size: file.size,
      visibility: file.visibility,
      url: url(file),
      dimensions: parseImageDimensions(file.metadata),
      favorite: star !== null,
      replaceable: file.metadata.library === true && file.userId === id,
      tags: file.mediaTags,
      ...(file.visibility === "public" &&
      file.folder === "reactions" &&
      file.metadata.source === "reaction"
        ? { reaction: { animated: file.metadata.animated === true } }
        : {}),
      createdAt: file.createdAt.toISOString(),
      updatedAt: (file.mediaUpdatedAt ?? file.createdAt).toISOString(),
      trashedAt: file.mediaTrashedAt?.toISOString() ?? null,
    })),
  };
};
