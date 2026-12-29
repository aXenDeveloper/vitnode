import type { Context } from "hono";

import { expect, it, vi } from "vitest";

import { core_files } from "@/database/files";
import {
  accessArticles,
  createAccessWorld,
  testAccessBoards,
} from "@/tests/content-access";

import { protectContentAccessFiles } from "./file-protection";
import { contentPrivateAdminFileUrl } from "./files";

it("rewrites committed moves together when a later transfer fails, skipping unmoved files", async () => {
  const request = (await createAccessWorld()).contextFor();
  const ids = [1, 2, 3, 4, 5];
  const document = ids.map(fileId => ({
    type: "image",
    attrs: { fileId, src: "public" },
  }));
  const rows = new Map<unknown, unknown[]>([
    [
      accessArticles.table,
      [{ ctid: "(0,1)", xmin: "12", document, recordId: "1" }],
    ],
    [core_files, ids.map(id => ({ id }))],
  ]);
  const db = {
    execute: vi.fn().mockResolvedValue([1]),
    select: () => ({
      from: (table: unknown) => ({
        where: () =>
          table === accessArticles.table
            ? { orderBy: () => ({ limit: () => rows.get(table) }) }
            : (rows.get(table) ?? []),
      }),
    }),
    selectDistinct: () => ({
      from: (table: unknown) =>
        table === accessArticles.table ? rows.get(core_files) : [],
    }),
  };
  const makeFilePrivate = vi.fn((id: number) => {
    if (id === 4) throw new Error("storage failure");
    return id === 2 ? "unchanged" : "moved";
  });
  const state = { core: request.get("core"), db, storage: { makeFilePrivate } };
  const c = {
    get: (key: keyof typeof state) => state[key],
  } as unknown as Context;

  await expect(
    protectContentAccessFiles(c, testAccessBoards.id),
  ).rejects.toThrow("storage failure");
  expect(makeFilePrivate.mock.calls.map(([id]) => id)).toEqual([1, 2, 3, 4]);
  expect(db.execute).toHaveBeenCalledTimes(1);
  expect(document.map(node => node.attrs.src)).toEqual([
    contentPrivateAdminFileUrl(1),
    "public",
    contentPrivateAdminFileUrl(3),
    "public",
    "public",
  ]);
});
