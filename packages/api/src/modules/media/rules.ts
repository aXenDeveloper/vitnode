import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import type { MediaAction } from "@/lib/media-contract";
import type { MediaPolicy } from "@/lib/media-policy";

const id = z.number().int().positive().max(2147483647);
const param = z.coerce.number().int().positive().max(2147483647);
const ids = z
  .array(id)
  .min(1)
  .max(100)
  .refine(values => new Set(values).size === values.length);
const parentId = id.nullable();
const folder = z.boolean().optional();
export const mediaName = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .refine(
    name =>
      !/[\\/]/u.test(name) &&
      !/^\.{1,2}$/u.test(name) &&
      [...name].every(ch => ch.charCodeAt(0) >= 32),
  );
export const mediaBody = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("createFolder"),
    name: mediaName,
    parentId: parentId.optional(),
    directory: z.boolean().optional(),
  }),
  z.object({ action: z.literal("rename"), name: mediaName, id, folder }),
  z.object({ action: z.literal("move"), ids, parentId, folder }),
  z.object({
    action: z.literal("duplicate"),
    id,
    parentId: parentId.optional(),
  }),
  z.object({ action: z.literal("favorite"), ids, value: z.boolean() }),
  z.object({
    action: z.literal("tags"),
    id,
    tags: z.array(z.string().trim().min(1).max(48)).max(20),
  }),
  z.object({ action: z.enum(["trash", "restore", "purge"]), ids, folder }),
  z.object({ action: z.literal("transfer"), id, userId: id }),
  z.object({ action: z.literal("revert"), id, versionId: id }),
]);

export const mediaQuery = z.object({
  folderId: param.optional(),
  view: z.enum(["all", "favorites", "recent", "trash", "folder"]).optional(),
  kind: z.enum(["image", "video", "audio", "document", "archive"]).optional(),
  search: z.string().trim().max(255).optional(),
  sort: z.enum(["name", "size", "createdAt", "mimeType"]).optional(),
  order: z.enum(["asc", "desc"]).optional(),
  page: param.optional(),
  detailId: param.optional(),
  picker: z.literal("1").optional(),
  contentTypeId: z.string().max(100).optional(),
  purpose: z.enum(["editor", "field"]).optional(),
});
export const mediaUpload = z.object({
  file: z.instanceof(File).openapi({ type: "string", format: "binary" }),
  folderId: param.optional(),
  replaceId: param.optional(),
  duplicate: z.literal("1").optional(),
  contentTypeId: z.string().max(100).optional(),
});

export const requireMedia = (
  allowed: boolean,
  status: 400 | 403 | 404 | 409 = 403,
): void => {
  if (!allowed) throw new HTTPException(status);
};

export const mayChange = (policy: MediaPolicy, op: MediaAction): boolean => {
  if ("folder" in op && op.folder && !policy.folders) return false;
  switch (op.action) {
    case "createFolder":
      return policy.folders && (!op.directory || policy.uploadFolders);
    case "favorite":
      return true;
    case "tags":
    case "rename":
      return policy.rename;
    case "move":
      return policy.move;
    case "duplicate":
      return policy.duplicate && policy.upload;
    case "trash":
      return policy.remove;
    case "restore":
      return policy.restore;
    case "purge":
      return policy.purge;
    case "transfer":
      return policy.transfer;
    case "revert":
      return policy.versions && policy.replace;
  }
};

export interface Branch {
  id: number;
  parentId: number | null;
  userId: number;
  trashedAt: Date | null;
}

/** Check the proposed ancestry of every node of a moved subtree, including its deepest child. */
export const validateTree = (
  folders: Branch[],
  moved: number[],
  parentId: number | null,
  maxDepth: number | null,
): void => {
  const nodes = new Map(
    folders.map(f => [f.id, moved.includes(f.id) ? parentId : f.parentId]),
  );
  for (const node of folders) {
    let at: number | null = node.id;
    const path = new Set<number>();
    while (at !== null) {
      if (path.has(at) || !nodes.has(at)) throw new HTTPException(409);
      path.add(at);
      at = nodes.get(at) ?? null;
    }
    if (path.size > (maxDepth ?? 64) && moved.some(id => path.has(id)))
      throw new HTTPException(409);
  }
};

export const descendants = (folders: Branch[], roots: number[]): number[] => {
  const all = new Set(roots);
  const children = new Map<number, number[]>();
  for (const node of folders)
    if (node.parentId !== null) {
      const list = children.get(node.parentId) ?? [];
      list.push(node.id);
      children.set(node.parentId, list);
    }
  for (const id of all)
    for (const child of children.get(id) ?? []) all.add(child);
  return [...all];
};
