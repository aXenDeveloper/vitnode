import { OpenAPIHono } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { defineContentType } from "@/content/define";
import { field } from "@/content/fields";
import { createContentModel } from "@/content/server/model";
import { core_files } from "@/database/files";
import { CONFIDENTIAL_FILE_METADATA } from "@/lib/confidential-files";
import {
  ACCESS_PLUGIN_ID,
  accessTopics,
  BOARD,
  createAccessWorld,
  FILE,
  TOPIC,
  USER,
} from "@/tests/content-access";
import {
  ARCHIVE_FILE,
  archiveReplies,
  archiveTopics,
  createArchive,
  documentWith,
} from "@/tests/content-provenance";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import {
  bindContentAttachment,
  unbindContentAttachment,
} from "../../server/provenance";
import { CONTENT_ACCESS_REQUIRED_CODE } from "../const";
import { contentFileDownloadRoute } from "./download-route";

const download = (fileId: number) =>
  `/topic-files/${TOPIC.READERS}/files/${fileId}`;

describe("GET /{id}/files/{fileId}", () => {
  // The topic is in a board members read and only VIP downloads from.
  it.each([
    ["a guest, who cannot read the topic", undefined, FILE.PDF, 404],
    ["a reader without the download rule", USER.MEMBER, FILE.PDF, 403],
    ["a reader with it", USER.VIP, FILE.PDF, 200],
    ["a file the topic does not hold", USER.VIP, FILE.ELSEWHERE, 404],
  ])("answers %s with %i", async (_label, user, fileId, status) => {
    const world = await createAccessWorld();

    const response = await world.send("GET", download(fileId), { user });

    expect(response.status).toBe(status);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("says only that access is required, and never opens the file", async () => {
    const world = await createAccessWorld();

    const response = await world.send("GET", download(FILE.PDF), {
      user: USER.MEMBER,
    });

    await expect(response.json()).resolves.toEqual({
      accessRequired: true,
      code: CONTENT_ACCESS_REQUIRED_CODE,
    });
    expect(world.opened).toEqual([]);
  });

  it("serves an image to every reader, download rule or not", async () => {
    const world = await createAccessWorld();
    await world.memory.db
      .update(accessTopics.table)
      .set({ attachment: FILE.IMAGE })
      .where(eq(accessTopics.table.id, TOPIC.READERS));

    const response = await world.send("GET", download(FILE.IMAGE), {
      user: USER.MEMBER,
    });

    expect(response.status).toBe(200);
    expect(world.opened).toEqual(["b.png"]);
  });
});

describe("a file nobody in the thread uploaded", () => {
  // Members read the board, VIPs download from it.
  const setUp = async () => {
    const archive = await createArchive();
    const app = new OpenAPIHono();
    let user: null | number = null;
    app.use("*", async (c, next) => {
      for (const [key, value] of Object.entries(archive.contextValues(user))) {
        c.set(key as never, value as never);
      }
      await next();
    });
    const mount = (path: string, route: { handler: unknown; route: unknown }) =>
      app.route(
        path,
        new OpenAPIHono().openapi(route.route as never, route.handler as never),
      );
    const options = { pluginId: ACCESS_PLUGIN_ID };
    mount("/topics", contentFileDownloadRoute(archiveTopics, options));
    mount("/replies", contentFileDownloadRoute(archiveReplies, options));

    const { PDF, IMAGE, OWN } = ARCHIVE_FILE;
    const topicId = await archive.addTopic({ body: documentWith(PDF) });
    const replyId = await archive.addReply({
      author: USER.MEMBER,
      body: documentWith(PDF, IMAGE, OWN),
      topic: topicId,
    });

    return {
      ...archive,
      confirm: async (
        fileId: number,
        itemId = replyId,
        contentTypeId = "test.archive-reply",
      ) =>
        await archive.transaction(
          async tx =>
            await bindContentAttachment(
              archive.c,
              tx,
              { contentTypeId, field: "body", itemId },
              fileId,
            ),
        ),
      replyId,
      setTopic: async (values: Record<string, unknown>) =>
        await archive.db
          .update(archiveTopics.table)
          .set(values)
          .where(eq(archiveTopics.table.id, topicId)),
      status: async (
        as: null | number,
        fileId: number,
        path = `/replies/${replyId}`,
      ) => {
        user = as;

        return (await app.request(`${path}/files/${fileId}`)).status;
      },
      topicId,
    };
  };

  it("stays closed until it is confirmed, then follows the reader's rights", async () => {
    const { confirm, status } = await setUp();
    const { PDF, IMAGE } = ARCHIVE_FILE;
    expect(await status(USER.VIP, PDF)).toBe(404);

    await confirm(PDF);
    await confirm(IMAGE);

    expect(await status(USER.VIP, PDF)).toBe(200);
    expect(await status(USER.MEMBER, PDF)).toBe(403);
    expect(await status(null, PDF)).toBe(404);
    expect(await status(USER.MEMBER, IMAGE)).toBe(200);
    expect(await status(null, IMAGE)).toBe(404);
  });

  it("needs no confirmation when the author uploaded it", async () => {
    const { status } = await setUp();

    expect(await status(USER.VIP, ARCHIVE_FILE.OWN)).toBe(200);
  });

  it("opens in no other record that names it", async () => {
    const { addReply, confirm, status, topicId } = await setUp();
    const quote = await addReply({
      body: documentWith(ARCHIVE_FILE.PDF),
      topic: topicId,
    });
    await confirm(ARCHIVE_FILE.PDF);

    expect(await status(USER.VIP, ARCHIVE_FILE.PDF, `/replies/${quote}`)).toBe(
      404,
    );
    expect(await status(USER.VIP, ARCHIVE_FILE.PDF, `/topics/${topicId}`)).toBe(
      404,
    );
  });

  it.each<[string, (world: Awaited<ReturnType<typeof setUp>>) => unknown]>([
    [
      "it was withdrawn",
      async ({ c, replyId, transaction }) =>
        await transaction(
          async tx =>
            await unbindContentAttachment(
              c,
              tx,
              {
                contentTypeId: "test.archive-reply",
                field: "body",
                itemId: replyId,
              },
              ARCHIVE_FILE.PDF,
            ),
        ),
    ],
    [
      "the document no longer names it",
      async ({ db }) =>
        await db.update(archiveReplies.table).set({ body: documentWith() }),
    ],
    [
      "the file became public",
      async ({ db }) =>
        await db
          .update(core_files)
          .set({ visibility: "public" })
          .where(eq(core_files.id, ARCHIVE_FILE.PDF)),
    ],
    [
      "the file is one members sent each other",
      async ({ db }) =>
        await db
          .update(core_files)
          .set({ metadata: CONFIDENTIAL_FILE_METADATA })
          .where(eq(core_files.id, ARCHIVE_FILE.PDF)),
    ],
    [
      "the file is gone",
      async ({ db }) =>
        await db.delete(core_files).where(eq(core_files.id, ARCHIVE_FILE.PDF)),
    ],
    [
      "the reply is hidden",
      async ({ db }) =>
        await db.update(archiveReplies.table).set({ hiddenAt: new Date() }),
    ],
    [
      "the topic is hidden",
      async ({ setTopic }) => await setTopic({ hiddenAt: new Date() }),
    ],
    [
      "the topic is a draft",
      async ({ setTopic }) => await setTopic({ status: "draft" }),
    ],
  ])("closes again when %s", async (_label, change) => {
    const world = await setUp();
    await world.confirm(ARCHIVE_FILE.PDF);
    expect(await world.status(USER.VIP, ARCHIVE_FILE.PDF)).toBe(200);

    await change(world);

    expect(await world.status(USER.VIP, ARCHIVE_FILE.PDF)).toBe(404);
  });

  it("follows the author's own upload into a hidden topic no further", async () => {
    const { setTopic, status } = await setUp();
    await setTopic({ hiddenAt: new Date() });

    expect(await status(USER.VIP, ARCHIVE_FILE.OWN)).toBe(404);
  });

  it("obeys the forum its topic was moved to", async () => {
    const { confirm, setTopic, status } = await setUp();
    await confirm(ARCHIVE_FILE.PDF);

    await setTopic({ board: BOARD.OPEN });
    expect(await status(null, ARCHIVE_FILE.PDF)).toBe(200);

    await setTopic({ board: BOARD.VIP });
    expect(await status(USER.MEMBER, ARCHIVE_FILE.PDF)).toBe(404);
  });
});

describe("a file in a field that public reads leave out", () => {
  const { OWN } = ARCHIVE_FILE;
  const [IN_BODY, IN_NOTES, IN_FILE_FIELD, IN_FILES] = [1, 2, 3, 4];

  const setUp = async (visibility: boolean) => {
    const memoContentType = defineContentType({
      id: "test.memo",
      tableName: "test_memos",
      publication: true,
      visibility: visibility as true,
      fields: {
        title: field.text({ required: true }),
        slug: field.slug({ source: "title" }),
        body: field.richText({ nullable: true }),
        notes: field.richText({ nullable: true }),
        scan: field.file({ maxBytes: 1000, nullable: true }),
        scans: field.file({ maxBytes: 1000, max: 5, multiple: true }),
        author: field.user(),
      },
      publicApi: { path: "memos", fields: ["id", "title", "slug", "body"] },
      publicWrite: {
        ownership: { field: "author" },
        create: { fields: ["title", "body"], status: "published" },
        update: { fields: ["title", "body"] },
      },
    });
    const memos = createContentModel(memoContentType);
    const archive = await createArchive();
    const memo = (id: number, values: object) => ({
      author: USER.MEMBER,
      id,
      publishedAt: new Date("2026-01-01T00:00:00.000Z"),
      slug: `memo-${id}`,
      status: "published" as const,
      title: `Memo ${id}`,
      ...values,
    });
    await archive.db
      .insert(memos.table)
      .values([
        memo(IN_BODY, { body: documentWith(OWN) }),
        memo(IN_NOTES, { notes: documentWith(OWN) }),
        memo(IN_FILE_FIELD, { scan: OWN }),
        memo(IN_FILES, {}),
      ]);
    await archive.db
      .insert(memos.advancedTables.junctions.scans)
      .values({ itemId: IN_FILES, position: 0, relatedItemId: OWN });
    await grantStaffPermissions(archive.cache, {
      permissions: [
        {
          module: memos.definition.permissionModule,
          permission: "can_edit",
          plugin: ACCESS_PLUGIN_ID,
        },
      ],
      userId: USER.ROOT,
    });

    let user: null | number = null;
    const app = new OpenAPIHono();
    app.use("*", async (c, next) => {
      for (const [key, value] of Object.entries(archive.contextValues(user))) {
        c.set(key as never, value as never);
      }
      await next();
    });
    const { handler, route } = contentFileDownloadRoute(memos, {
      pluginId: ACCESS_PLUGIN_ID,
    });
    app.openapi(route as never, handler as never);

    return async (as: null | number) => {
      user = as;

      return await Promise.all(
        [IN_BODY, IN_NOTES, IN_FILE_FIELD, IN_FILES].map(
          async id => (await app.request(`/${id}/files/${OWN}`)).status,
        ),
      );
    };
  };

  it.each([true, false])(
    "opens for the author and editors only, with visibility %s",
    async visibility => {
      const statuses = await setUp(visibility);

      for (const reader of [null, USER.VIP]) {
        expect(await statuses(reader)).toEqual([200, 404, 404, 404]);
      }
      for (const writer of [USER.MEMBER, USER.ROOT]) {
        expect(await statuses(writer)).toEqual([200, 200, 200, 200]);
      }
    },
  );
});
