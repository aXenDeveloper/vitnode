import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it, vi } from "vitest";

import { core_files, core_files_alt } from "@/database/files";
import { core_languages } from "@/database/languages";
import { CONFIDENTIAL_FILE_METADATA } from "@/lib/confidential-files";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import {
  grantStaffPermissions,
  ROOT_STAFF_PERMISSIONS,
} from "@/tests/staff-permissions";

import { filesAdminModule } from "./files.module";

const ORDINARY = 1;
const TAGGED = 2;
const BETWEEN_MEMBERS = 3;

/** The file routes, called by an administrator who may do everything. */
const createHarness = async () => {
  const cache = createTestCache();
  await grantStaffPermissions(cache, {
    permissions: ROOT_STAFF_PERMISSIONS,
    userId: 9,
  });
  const memory = createMemoryDb([
    [
      core_files,
      [
        { id: ORDINARY, metadata: null },
        { id: TAGGED, metadata: { source: "avatar" } },
        { id: BETWEEN_MEMBERS, metadata: CONFIDENTIAL_FILE_METADATA },
      ].map(file => ({
        altPolicy: "disabled",
        createdAt: new Date(`2026-01-0${file.id}T00:00:00Z`),
        fingerprint: null,
        folder: "files",
        key: `files/${file.id}.png`,
        mimeType: "image/png",
        name: `${file.id}.png`,
        size: 1,
        userId: null,
        visibility: "private",
        ...file,
      })),
    ],
    [core_languages, [{ code: "en", name: "English" }]],
  ]);
  const deleteFile = vi.fn(async () => Promise.resolve());
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("admin", { user: { id: 9 } } as Context["var"]["admin"]);
    c.set("cache", cache);
    c.set("core", {
      storage: { adapter: {} },
    } as unknown as Context["var"]["core"]);
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("events", {
      emit: vi.fn(async () => Promise.resolve()),
    } as unknown as Context["var"]["events"]);
    c.set("storage", {
      deleteFile,
      openFile: async () => Promise.resolve({ body: "bytes" }),
    } as unknown as Context["var"]["storage"]);
    await next();
  });
  app.route("/", filesAdminModule.hono);

  return {
    call: async (method: string, path: string, body?: object) =>
      await app.request(path, {
        ...(body && {
          body: JSON.stringify(body),
          headers: { "Content-Type": "application/json" },
        }),
        method,
      }),
    deleteFile,
    memory,
  };
};

describe("files members sent each other", () => {
  it("are not in the list, nor in its total", async () => {
    const { call } = await createHarness();
    const list = (await (await call("GET", "/")).json()) as {
      edges: { id: number }[];
      pageInfo: { totalCount: number };
    };

    expect(list.edges.map(file => file.id)).toEqual([TAGGED, ORDINARY]);
    expect(list.pageInfo.totalCount).toBe(2);
  });

  it.each([
    ["GET", "download", undefined],
    ["GET", "alt", undefined],
    ["PUT", "alt", { languageCode: "en", text: "A cat" }],
  ])("do not exist for %s %s", async (method, path, body) => {
    const { call, memory } = await createHarness();

    expect(
      (await call(method, `/${BETWEEN_MEMBERS}/${path}`, body)).status,
    ).toBe(404);
    expect(memory.rows(core_files_alt)).toEqual([]);
    expect((await call(method, `/${TAGGED}/${path}`, body)).status).toBe(200);
  });

  it("cannot be deleted by their id", async () => {
    const { call, deleteFile } = await createHarness();

    expect((await call("DELETE", `/${BETWEEN_MEMBERS}`)).status).toBe(404);
    expect(deleteFile).not.toHaveBeenCalled();
    expect((await call("DELETE", `/${TAGGED}`)).status).toBe(200);
  });

  it("cannot be opened to AI by changing their alt policy", async () => {
    const { call, memory } = await createHarness();
    for (const id of [TAGGED, BETWEEN_MEMBERS]) {
      await call("PUT", `/${id}/alt-policy`, { altPolicy: "automatic" });
    }

    expect(memory.rows(core_files).map(file => file.altPolicy)).toEqual([
      "disabled",
      "automatic",
      "disabled",
    ]);
  });
});
