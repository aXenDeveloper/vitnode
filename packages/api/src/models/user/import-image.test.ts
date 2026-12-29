import type { Table } from "drizzle-orm";
import type { Context } from "hono";

import { eq } from "drizzle-orm";
import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

import { defineContentType } from "@/content/define";
import { field } from "@/content/fields";
import { createContentModel } from "@/content/server/model";
import { core_admin_sessions } from "@/database/admins";
import { core_audit_logs } from "@/database/audit";
import { core_content_file_refs } from "@/database/content";
import { core_files } from "@/database/files";
import { core_reactions } from "@/database/reactions";
import { core_roles } from "@/database/roles";
import { core_sessions } from "@/database/sessions";
import { core_site_settings } from "@/database/site";
import { core_users } from "@/database/users";
import { sessionCacheKey } from "@/models/session-cache";
import { createTestCache } from "@/tests/cache";
import { pngHeader } from "@/tests/images";
import { createImportMembersWorld, ROLE, USER } from "@/tests/import-members";

import type { CheckedUserImage, HistoricalUserImage } from "./import-image";

import {
  attachHistoricalUserImage,
  checkHistoricalUserImage,
} from "./import-image";

const FILE = 5;
const OTHER_FILE = 9;
const PNG = pngHeader(200, 100);
const SVG = Buffer.from("<svg onload=alert(1)></svg>");
const GIF = Buffer.from("GIF89a\u0001\u0000\u0001\u0000");
const wanted: HistoricalUserImage = {
  fileId: FILE,
  kind: "avatar",
  userId: USER.MEMBER,
};

const albums = createContentModel(
  defineContentType({
    id: "test.album",
    tableName: "test_albums",
    fields: {
      title: field.text({ required: true, maxLength: 200 }),
      cover: field.file({ maxBytes: 1000, nullable: true }),
      pictures: field.file({ max: 5, maxBytes: 1000, multiple: true }),
    },
  }),
);
const album_pictures = albums.advancedTables.junctions
  .pictures as unknown as Table;

const person = (id: number, values: object = {}) => ({
  avatarId: null,
  coverId: null,
  email: `${id}@example.com`,
  id,
  name: `Member ${id}`,
  nameCode: `member-${id}`,
  roleId: id === USER.ROOT ? ROLE.ROOT : ROLE.MEMBER,
  ...values,
});

const setUp = async ({
  bytes = PNG,
  file = {},
  member = {},
  other = {},
  seed = [],
}: {
  bytes?: Uint8Array;
  file?: object;
  member?: object;
  other?: object;
  seed?: [Table, readonly object[]][];
} = {}) => {
  const readBytes = vi.fn(
    async (_key: string, limit: number) =>
      await Promise.resolve(
        bytes.byteLength <= limit ? Buffer.from(bytes) : null,
      ),
  );
  const world = createImportMembersWorld({
    core: { contentModels: [{ model: albums, pluginId: "x" }], storage: {} },
    seed: [
      [
        core_files,
        [
          {
            fingerprint: createHash("sha256").update(bytes).digest("hex"),
            folder: "avatars",
            id: FILE,
            key: "secret-key.png",
            // What the upload claimed. The bytes say otherwise.
            metadata: { dimensions: { height: 1, width: 1 } },
            mimeType: "image/png",
            name: "me.png",
            size: bytes.byteLength,
            userId: USER.MEMBER,
            visibility: "public",
            ...file,
          },
        ],
      ],
      ...(
        [
          albums.table,
          album_pictures,
          core_content_file_refs,
          core_reactions,
          core_site_settings,
          core_sessions,
          core_admin_sessions,
        ] as Table[]
      )
        .filter(table => !seed.some(([given]) => given === table))
        .map(table => [table, []] as [Table, readonly object[]]),
      ...seed,
    ],
    storage: { readBytes },
    users: [person(USER.ROOT, other), person(USER.MEMBER, member)],
  });
  const cache = createTestCache();
  const site = {
    get: (key: string): unknown =>
      key === "cache" ? cache : world.site.get(key as never),
  } as unknown as Context;
  const db = world.memory.db as unknown as Context["var"]["db"];
  await db.update(core_roles).set({
    allowUploadAvatar: false,
    maxAvatarSize: 2048,
    maxCoverSize: 5120,
  });

  return {
    ...world,
    attach: async (image: CheckedUserImage) =>
      await world.transaction(
        async tx => await attachHistoricalUserImage(site, tx, image),
      ),
    check: async (input: object = wanted) =>
      await checkHistoricalUserImage(site, input as HistoricalUserImage),
    cache,
    db,
    site,
    member: () => world.rows(core_users).find(({ id }) => id === USER.MEMBER),
    readBytes,
  };
};

type World = Awaited<ReturnType<typeof setUp>>;

const ready = async ({ check }: World): Promise<CheckedUserImage> => {
  const result = await check();
  if (result.status !== "ready") throw new Error(JSON.stringify(result));

  return result.image;
};

describe("a member's old picture", () => {
  it("is linked once, quietly, with what its bytes say", async () => {
    const world = await setUp();
    const image = await ready(world);
    expect(image).toMatchObject({
      dimensions: { height: 100, width: 200 },
      mimeType: "image/png",
    });

    await expect(world.attach(image)).resolves.toMatchObject({
      status: "linked",
    });
    expect(world.member()).toMatchObject({ avatarId: FILE, coverId: null });
    const known = { status: "already_linked" };
    await expect(world.check()).resolves.toEqual(known);
    await expect(world.attach(image)).resolves.toEqual(known);
    expect(world.emitted).toEqual([]);
    expect(world.rows(core_audit_logs)).toEqual([]);
  });

  it("shows at once in the sessions they have open", async () => {
    const world = await setUp({
      seed: [
        [
          core_sessions,
          [
            { deviceId: 3, id: 1, token: "theirs", userId: USER.MEMBER },
            { deviceId: 4, id: 2, token: "another's", userId: USER.ROOT },
          ],
        ],
      ],
    });
    const keys = [
      sessionCacheKey("theirs", 3),
      sessionCacheKey("another's", 4),
    ];
    for (const key of keys) await world.cache.setSystem(key, "old", 60);
    const remembered = async () =>
      await Promise.all(
        keys.map(async key => await world.cache.getSystem(key)),
      );
    const result = await world.attach(await ready(world));
    if (result.status !== "linked") throw new Error(result.status);
    expect(await remembered()).toEqual(["old", "old"]);

    await result.afterCommit();

    expect(await remembered()).toEqual([null, "old"]);
  });

  it("is unlinked by a rollback, and its file serves the next run", async () => {
    const world = await setUp();
    const image = await ready(world);

    await expect(
      world.transaction(async tx => {
        await attachHistoricalUserImage(world.site, tx, image);
        throw new Error("the host failed");
      }),
    ).rejects.toThrow("the host failed");
    expect(world.member()?.avatarId).toBeNull();
    expect(world.rows(core_files)).toHaveLength(1);

    await expect(world.attach(image)).resolves.toMatchObject({
      status: "linked",
    });
  });

  it("never replaces one they have, chosen before or in between", async () => {
    const occupied = { fileId: OTHER_FILE, status: "occupied" };
    const before = await setUp({ member: { avatarId: OTHER_FILE } });
    await expect(before.check()).resolves.toEqual(occupied);
    expect(before.readBytes).not.toHaveBeenCalled();

    const world = await setUp();
    const image = await ready(world);
    await world.db
      .update(core_users)
      .set({ avatarId: OTHER_FILE })
      .where(eq(core_users.id, USER.MEMBER));
    await expect(world.attach(image)).resolves.toEqual(occupied);
    expect(world.member()?.avatarId).toBe(OTHER_FILE);
  });

  it("goes beside another cover", async () => {
    const world = await setUp({ member: { coverId: OTHER_FILE } });

    await world.attach(await ready(world));

    expect(world.member()).toMatchObject({
      avatarId: FILE,
      coverId: OTHER_FILE,
    });
  });
});

describe("a file that can't be the picture", () => {
  const holds = (table: Table, row: object) => ({
    seed: [[table, [row]]] as [Table, readonly object[]][],
  });

  it.each<[string, string, Parameters<typeof setUp>[0]]>([
    [
      "private, before anything else about it",
      "not_public",
      { file: { folder: "archive", userId: null, visibility: "private" } },
    ],
    ["another member's", "other_owner", { file: { userId: USER.ROOT } }],
    ["nobody's", "other_owner", { file: { userId: null } }],
    [
      "uploaded for something else",
      "other_folder",
      { file: { folder: "covers" } },
    ],
    ["an SVG", "type_unsupported", { file: { mimeType: "image/svg+xml" } }],
    ["a GIF", "type_unsupported", { file: { mimeType: "image/gif" } }],
    ["of no known type", "type_unsupported", { file: { mimeType: null } }],
    ["an SVG called PNG", "type_mismatch", { bytes: SVG }],
    ["a GIF called PNG", "type_mismatch", { bytes: GIF }],
    [
      "a PNG called JPEG",
      "type_mismatch",
      { file: { mimeType: "image/jpeg" } },
    ],
    [
      "too large for the member's role",
      "too_large",
      { file: { size: 2048 * 1024 + 1 } },
    ],
    [
      "too many pixels",
      "too_many_pixels",
      { bytes: pngHeader(20_000, 20_000) },
    ],
    ["without a side", "damaged", { bytes: pngHeader(0, 5) }],
    ["other bytes", "damaged", { file: { fingerprint: "0".repeat(64) } }],
    ["another member's avatar", "in_use", { other: { avatarId: FILE } }],
    ["another member's cover", "in_use", { other: { coverId: FILE } }],
    ["their own cover", "in_use", { member: { coverId: FILE } }],
    [
      "kept by a version of a record",
      "in_use",
      holds(core_content_file_refs, { fileId: FILE, id: 1, revisionId: 1 }),
    ],
    [
      "in a file field",
      "in_use",
      holds(albums.table, { cover: FILE, id: 1, title: "A" }),
    ],
    [
      "in a field of several files",
      "in_use",
      holds(album_pictures, { itemId: 1, position: 0, relatedItemId: FILE }),
    ],
    ["a reaction", "in_use", holds(core_reactions, { fileId: FILE, id: 1 })],
    [
      "the poster of a reaction",
      "in_use",
      holds(core_reactions, { id: 1, posterFileId: FILE }),
    ],
    ...(
      [
        "appIcon192FileId",
        "appIcon512FileId",
        "faviconFileId",
        "logoDarkFileId",
        "logoFileId",
        "socialImageFileId",
      ] as const
    ).map(
      column =>
        [
          `the site's ${column}`,
          "in_use",
          holds(core_site_settings, { [column]: FILE, id: 1 }),
        ] as [string, string, Parameters<typeof setUp>[0]],
    ),
  ])("is %s", async (_label, problem, options) => {
    const world = await setUp(options);

    await expect(world.check()).resolves.toEqual({
      problem,
      status: "invalid",
    });
    expect(world.member()?.avatarId).toBeNull();
  });

  it("is refused by its size before its bytes are read", async () => {
    const world = await setUp({ file: { size: 2048 * 1024 + 1 } });

    await world.check();

    expect(world.readBytes).not.toHaveBeenCalled();
  });

  it("is gone, or belongs to nobody we know", async () => {
    const world = await setUp();
    world.readBytes.mockResolvedValueOnce(null);

    await expect(world.check()).resolves.toMatchObject({
      problem: "unreadable",
    });
    await expect(world.check({ ...wanted, fileId: 77 })).resolves.toMatchObject(
      { problem: "file_missing" },
    );
    await expect(world.check({ ...wanted, userId: 77 })).resolves.toMatchObject(
      { problem: "member_missing" },
    );
    world.readBytes.mockRejectedValueOnce(new Error("The bucket is down."));
    await expect(world.check()).rejects.toThrow("The bucket is down.");
  });

  it.each<[string, string, (world: World) => PromiseLike<unknown>]>([
    [
      "made private",
      "not_public",
      async ({ db }) =>
        await db.update(core_files).set({ visibility: "private" }),
    ],
    [
      "given away",
      "other_owner",
      async ({ db }) => await db.update(core_files).set({ userId: USER.ROOT }),
    ],
    [
      "written anew",
      "damaged",
      async ({ db }) =>
        await db.update(core_files).set({ fingerprint: "1".repeat(64) }),
    ],
    ["deleted", "file_missing", async ({ db }) => await db.delete(core_files)],
    [
      "taken by somebody else",
      "in_use",
      async ({ db }) =>
        await db
          .update(core_users)
          .set({ avatarId: FILE })
          .where(eq(core_users.id, USER.ROOT)),
    ],
  ])("was %s after the check", async (_label, problem, change) => {
    const world = await setUp();
    const image = await ready(world);
    await change(world);

    await expect(world.attach(image)).resolves.toEqual({
      problem,
      status: "invalid",
    });
    expect(world.member()?.avatarId).toBeNull();
  });
});

describe("a wrong call", () => {
  it.each([
    ["an address", { url: "https://example.com/a.png" }, "url"],
    ["another kind", { kind: "logo" }, "kind"],
    ["an id no file has", { fileId: 2_147_483_648 }, "fileId"],
  ])("names %s", async (_label, wrong, wrongField) => {
    const world = await setUp();

    await expect(world.check({ ...wanted, ...wrong })).rejects.toMatchObject({
      code: "invalid",
      field: wrongField,
    });
  });

  it("brings evidence of its own, or no transaction", async () => {
    const world = await setUp();
    const image = await ready(world);

    await expect(world.attach({ ...image })).rejects.toMatchObject({
      code: "not_checked",
    });
    await expect(
      attachHistoricalUserImage(world.site, world.db, image),
    ).rejects.toMatchObject({ code: "transaction_required" });
    expect(world.member()?.avatarId).toBeNull();
  });
});
