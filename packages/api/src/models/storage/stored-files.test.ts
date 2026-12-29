import type { Context } from "hono";

import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ContentDatabase } from "@/content/server/service";
import type { StorageApiPlugin } from "@/models/storage";

import { LocalStorageAdapter } from "@/adapters/storage/local";
import { StorageModel } from "@/models/storage";
import { createMemoryDb } from "@/tests/memory-db";

import type { StoredFileQuery } from "./stored-files";

import { findStoredFile, listUnclaimedPrivateObjects } from "./stored-files";

const FOLDER = "archive";
const MARKER = "archiveFile";
const TOKEN = "transfer-0001";
const MONTH = "2026-12";
const NOW = new Date("2026-12-10T12:00:00.000Z");

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "vitnode-stored-files-"));
  // The Local adapter stores below the working directory.
  vi.spyOn(process, "cwd").mockReturnValue(root);
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  rmSync(root, { force: true, recursive: true });
});

const pathOf = (key: string) => join(root, "storage/private", key);

const setUp = (
  change: (adapter: StorageApiPlugin) => StorageApiPlugin = adapter => adapter,
) => {
  const { db } = createMemoryDb();
  const values: Record<string, unknown> = {
    core: { storage: { adapter: change(LocalStorageAdapter()) } },
    db,
  };
  const c = { get: (key: string) => values[key] } as unknown as Context;
  const storage = new StorageModel(c as never);
  values.storage = storage;

  return {
    c,
    db: db as unknown as Context["var"]["db"],
    /** An object without a row, as an upload that died halfway leaves it. */
    orphan: (name: string, { ageInMinutes }: { ageInMinutes: number }) => {
      const key = `${MONTH.replace("-", "/")}/${FOLDER}/${name}`;
      mkdirSync(join(pathOf(key), ".."), { recursive: true });
      writeFileSync(pathOf(key), "zz");
      const date = new Date(NOW.getTime() - ageInMinutes * 60_000);
      utimesSync(pathOf(key), date, date);

      return key;
    },
    upload: async (metadata: Record<string, string> = { [MARKER]: TOKEN }) =>
      await storage.upload({
        file: new File(["abc"], "scan.pdf", { type: "application/pdf" }),
        folder: FOLDER,
        metadata,
        userId: null,
        visibility: "private",
      }),
  };
};

const query: StoredFileQuery = {
  find: { marker: { key: MARKER, value: TOKEN } },
  folder: FOLDER,
  userId: null,
  visibility: "private",
};

describe("findStoredFile", () => {
  it("finds the file of an upload whose answer got lost, by marker and by id", async () => {
    const { c, db, upload } = setUp();
    await expect(findStoredFile(c, query)).resolves.toEqual({
      status: "absent",
    });
    const { id, key } = await upload();
    const found = {
      file: { folder: FOLDER, id, key, size: 3, visibility: "private" },
      status: "found",
    };

    await expect(
      findStoredFile(c, query, { checkObject: true }),
    ).resolves.toMatchObject(found);
    await expect(
      db.transaction(
        async tx => await findStoredFile(c, { ...query, find: { id } }, { tx }),
      ),
    ).resolves.toMatchObject(found);
  });

  it.each<[string, Partial<StoredFileQuery>]>([
    ["folder", { folder: "avatars" }],
    ["sha256", { sha256: "0".repeat(64) }],
    ["size", { size: 9 }],
    ["userId", { userId: 4 }],
    ["visibility", { visibility: "public" }],
  ])("never hands out a file with another %s", async (field, wanted) => {
    const { c, upload } = setUp();
    const { id } = await upload();

    await expect(findStoredFile(c, { ...query, ...wanted })).resolves.toEqual({
      fields: [field],
      fileId: id,
      status: "mismatch",
    });
  });

  it("doesn't choose between several files, and names ten at most", async () => {
    const { c, upload } = setUp();
    const ids: number[] = [];
    for (let index = 0; index < 11; index++) ids.push((await upload()).id);

    await expect(findStoredFile(c, query)).resolves.toEqual({
      fileIds: ids.slice(0, 10),
      status: "ambiguous",
    });
  });

  it.each([
    ["changed", (path: string) => writeFileSync(path, "xyz")],
    ["changed", (path: string) => writeFileSync(path, "longer")],
    ["missing", (path: string) => rmSync(path)],
  ])("reads the object when asked, and says it is %s", async (reason, harm) => {
    const { c, upload } = setUp();
    const { id, key } = await upload();
    harm(pathOf(key));

    await expect(findStoredFile(c, query)).resolves.toMatchObject({
      status: "found",
    });
    await expect(
      findStoredFile(c, query, { checkObject: true }),
    ).resolves.toEqual({ fileId: id, reason, status: "unreadable" });
  });

  it.each<[string, object, string]>([
    ["a folder outside", { folder: "../secret-place" }, "folder"],
    ["a hash in capitals", { sha256: "A".repeat(64) }, "sha256"],
    [
      "a short marker",
      { find: { marker: { key: MARKER, value: "short" } } },
      "find.marker.value",
    ],
    [
      "an id and a marker",
      { find: { id: 1, marker: { key: MARKER, value: TOKEN } } },
      "find",
    ],
  ])("refuses %s without quoting it", async (_label, wrong, field) => {
    const { c } = setUp();

    const error: unknown = await findStoredFile(c, {
      ...query,
      ...wrong,
    }).catch((reason: unknown) => reason);

    expect(error).toMatchObject({ code: "invalid", field });
    expect(String(error)).not.toMatch(/secret-place|AAAA|short/);
  });

  it("refuses the database in place of a transaction", async () => {
    const { c, db } = setUp();

    await expect(
      findStoredFile(c, query, { tx: db as unknown as ContentDatabase }),
    ).rejects.toMatchObject({ code: "transaction_required" });
  });
});

describe("listUnclaimedPrivateObjects", () => {
  const wanted = { folder: FOLDER, markerKey: MARKER, month: MONTH };

  it("shows what a crash between object and row left, page by page", async () => {
    const { c, orphan, upload } = setUp();
    await upload();
    const fresh = orphan("fresh.pdf", { ageInMinutes: 5 });
    const old = orphan("old.pdf", { ageInMinutes: 61 });
    // A folder of its own, maybe somebody else's.
    orphan("scans/other.pdf", { ageInMinutes: 61 });

    // The upload is simply repeated, and the object of the first one stays.
    await expect(findStoredFile(c, query)).resolves.toMatchObject({
      status: "found",
    });
    await expect(listUnclaimedPrivateObjects(c, wanted)).resolves.toMatchObject(
      {
        cursor: null,
        objects: [
          { key: fresh, recent: true, size: 2 },
          { key: old, recent: false, size: 2 },
        ],
        status: "listed",
      },
    );

    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await listUnclaimedPrivateObjects(c, {
        ...wanted,
        cursor,
        limit: 1,
      });
      if (page.status !== "listed") throw new Error(page.status);
      seen.push(...page.objects.map(({ key }) => key));
      cursor = page.cursor ?? undefined;
    } while (cursor !== undefined);
    expect(seen).toEqual([fresh, old]);
  });

  it("lists nothing in a folder that isn't the caller's alone", async () => {
    const { c, orphan, upload } = setUp();
    orphan("old.pdf", { ageInMinutes: 61 });
    await upload({ kind: "invoice" });

    await expect(listUnclaimedPrivateObjects(c, wanted)).resolves.toEqual({
      status: "shared_folder",
    });
  });

  it.each<[string, (adapter: StorageApiPlugin) => StorageApiPlugin]>([
    ["no_private_store", adapter => ({ ...adapter, private: undefined })],
    [
      "no_listing",
      adapter => ({
        ...adapter,
        private: adapter.private && { ...adapter.private, list: undefined },
      }),
    ],
  ])("says when it can't look: %s", async (reason, change) => {
    const { c } = setUp(change);

    await expect(listUnclaimedPrivateObjects(c, wanted)).resolves.toEqual({
      reason,
      status: "unsupported",
    });
  });

  it("leaves out what a bucket lists of folders below it", async () => {
    const prefix = `${MONTH.replace("-", "/")}/${FOLDER}/`;
    const { c } = setUp(adapter => ({
      ...adapter,
      private: adapter.private && {
        ...adapter.private,
        list: async () =>
          await Promise.resolve({
            cursor: null,
            objects: ["", "mine.pdf", "scans/theirs.pdf"].map(name => ({
              key: `${prefix}${name}`,
            })),
          }),
      },
    }));

    await expect(listUnclaimedPrivateObjects(c, wanted)).resolves.toEqual({
      cursor: null,
      // Without a date it may be an upload that is still running.
      objects: [
        {
          key: `${prefix}mine.pdf`,
          modifiedAt: null,
          recent: true,
          size: null,
        },
      ],
      status: "listed",
    });
  });

  it("doesn't take a storage that fails for an empty one", async () => {
    const { c } = setUp(adapter => ({
      ...adapter,
      private: adapter.private && {
        ...adapter.private,
        list: async () => await Promise.reject(new Error("Access denied")),
      },
    }));

    await expect(listUnclaimedPrivateObjects(c, wanted)).rejects.toThrow(
      "Access denied",
    );
  });
});
