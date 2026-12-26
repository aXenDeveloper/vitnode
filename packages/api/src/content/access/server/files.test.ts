import { OpenAPIHono } from "@hono/zod-openapi";
import { eq, inArray } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

import type { AnyContentModel, ContentModel } from "@/content/server/model";
import type { AnyContentTypeDefinition } from "@/content/types";

import { defineContentType } from "@/content/define";
import { field } from "@/content/fields";
import { createContentModel } from "@/content/server/model";
import { bindContentAttachment } from "@/content/server/provenance";
import { core_files } from "@/database/files";
import {
  ACCESS_PLUGIN_ID,
  accessArticles,
  ARTICLE,
  BOARD,
  createAccessWorld,
  FILE,
  testAccessArticleContentType,
  USER,
} from "@/tests/content-access";
import {
  ARCHIVE_FILE,
  archiveReplies,
  archiveTopics,
  createArchive,
  documentWith,
} from "@/tests/content-provenance";

import { contentFileDownloadRoute } from "./download-route";
import { protectContentPublicRowFiles } from "./files";

const route = (fileId: number) =>
  expect.stringMatching(
    new RegExp(
      `/api/@vitnode/example/content/access-articles/${ARTICLE}/files/${fileId}$`,
    ),
  );

const row = () => ({
  attachment: {
    id: FILE.PDF,
    mimeType: "application/pdf",
    name: "a.pdf",
    size: 3,
    url: "https://storage.example/a.pdf",
  },
  body: {
    content: [
      {
        attrs: { fileId: FILE.PDF, name: "a.pdf", size: 3, src: "a.pdf" },
        type: "attachment",
      },
      { attrs: { fileId: FILE.IMAGE, src: "b.png" }, type: "image" },
    ],
    type: "doc",
  },
  id: ARTICLE,
});

const protect = async (userId: number) => {
  const world = await createAccessWorld();
  const [protectedRow] = await protectContentPublicRowFiles(
    world.contextFor(userId),
    testAccessArticleContentType,
    [row()],
  );

  return protectedRow as ReturnType<typeof row>;
};

describe("protectContentPublicRowFiles", () => {
  it("strips the attachments a reader may not download, in fields and rich text", async () => {
    const { attachment, body } = await protect(USER.MEMBER);

    expect(attachment).toEqual({
      id: FILE.PDF,
      mimeType: null,
      name: "",
      restricted: true,
      size: 0,
      url: "",
    });
    expect(body.content[0]).toEqual({
      attrs: {
        fileId: null,
        mimeType: null,
        name: null,
        restricted: true,
        size: null,
        src: null,
      },
      type: "attachment",
    });
  });

  it("uses the current library object when a rich-text image is replaced", async () => {
    const world = await createAccessWorld();
    await world.memory.db
      .update(core_files)
      .set({
        visibility: "public",
        key: "new.png",
        metadata: { library: true },
      })
      .where(eq(core_files.id, FILE.IMAGE));
    const context = world.contextFor(USER.MEMBER);
    Object.assign(context.get("core").storage?.adapter ?? {}, {
      getUrl: (key: string) => "https://storage.example/" + key,
    });
    const [result] = await protectContentPublicRowFiles(
      context,
      testAccessArticleContentType,
      [row()],
    );
    expect(nodesOf(result)[1].attrs).toMatchObject({
      fileId: FILE.IMAGE,
      src: "https://storage.example/new.png",
    });
  });

  it("shows images to every reader, through the authorized route", async () => {
    const { body } = await protect(USER.MEMBER);

    expect(body.content[1]).toEqual({
      attrs: { fileId: FILE.IMAGE, src: route(FILE.IMAGE) },
      type: "image",
    });
  });

  it("points a reader who may download at the authorized route", async () => {
    const { attachment, body } = await protect(USER.VIP);

    expect(attachment).toMatchObject({ name: "a.pdf", url: route(FILE.PDF) });
    expect(body.content[0].attrs).toMatchObject({
      name: "a.pdf",
      src: route(FILE.PDF),
    });
  });
});

/** The status the real download route answers `user` with. */
const downloadStatus = async (
  world: { contextValues: (userId: null | number) => Record<string, unknown> },
  model: AnyContentModel,
  user: null | number,
  itemId: number,
  fileId: number,
): Promise<number> => {
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    for (const [key, value] of Object.entries(world.contextValues(user))) {
      c.set(key as never, value as never);
    }
    await next();
  });
  const { handler, route: definition } = contentFileDownloadRoute(
    model as unknown as ContentModel<AnyContentTypeDefinition>,
    { pluginId: ACCESS_PLUGIN_ID },
  );
  app.openapi(definition as never, handler as never);

  return (await app.request(`/${itemId}/files/${fileId}`)).status;
};

/** What a document or its importer may claim about a file. None of it is true. */
const FORGED = {
  mimeType: "image/png",
  name: "payroll-2014.pdf",
  placeholder: "forged-thumbhash",
  size: 987_654,
  src: "https://storage.example/private/payroll-2014.pdf",
  variants: [{ src: "https://evil.example/pixel.png", width: 640 }],
};
const FORGED_TEXT = /payroll|forged|987654|evil|storage\.example/;

interface TestNode {
  attrs?: Record<string, unknown>;
  type: string;
}

const nodesOf = (row: unknown): TestNode[] =>
  (row as { body: { content: TestNode[] } }).body.content;

describe("a document and the download route agree on every file", () => {
  const MISSING = 999;
  // In the archive's READERS board members read, and only VIPs download.
  const cases = [
    ["an image", 80, "image", "image/webp", 200],
    ["an image as an attachment", 81, "attachment", "image/webp", 200],
    ["audio", 82, "audio", "audio/mpeg", 403],
    ["a video", 83, "video", "video/mp4", 403],
    ["a PDF that says it is an image", 84, "image", "application/pdf", 403],
    ["a file of an unknown type", 85, "image", null, 403],
  ] as const;

  const setUp = async () => {
    const archive = await createArchive();
    await archive.db.insert(core_files).values(
      cases.map(([, id, , mimeType]) => ({
        folder: "archive",
        id,
        key: `${id}`,
        mimeType,
        name: `stored-${id}`,
        size: 3,
        userId: USER.MEMBER,
        visibility: "private" as const,
      })),
    );
    const topic = await archive.addTopic();
    const reply = await archive.addReply({
      author: USER.MEMBER,
      body: {
        content: [
          ...cases.map(([, fileId, type]) => ({
            attrs: { ...FORGED, fileId },
            type,
          })),
          { attrs: { ...FORGED, fileId: MISSING }, type: "attachment" },
          { attrs: { src: "https://youtu.be/x" }, type: "video" },
        ],
        type: "doc",
      },
      topic,
    });

    return {
      nodesFor: async (user: number) =>
        nodesOf(
          await archiveReplies
            .publicService?.(archive.contextFor(user))
            .findById(reply),
        ),
      reply,
      status: async (user: number, fileId: number) =>
        await downloadStatus(archive, archiveReplies, user, reply, fileId),
    };
  };

  it("for a reader who may not download", async () => {
    const { nodesFor, status } = await setUp();
    const nodes = await nodesFor(USER.MEMBER);

    for (const [index, [label, fileId, type, , expected]] of cases.entries()) {
      expect(await status(USER.MEMBER, fileId), label).toBe(expected);
      if (expected === 200) {
        expect(nodes[index].type, label).toBe(type);
        expect(nodes[index].attrs, label).toMatchObject({
          fileId,
          src: expect.stringMatching(new RegExp(`/files/${fileId}$`)),
        });
        expect(nodes[index].attrs, label).not.toHaveProperty("variants");
        expect(nodes[index].attrs, label).not.toHaveProperty("placeholder");
      } else {
        expect(nodes[index], label).toEqual({
          attrs: {
            fileId: null,
            mimeType: null,
            name: null,
            restricted: true,
            size: null,
            src: null,
          },
          type: "attachment",
        });
      }
    }
    const [missing, embed] = nodes.slice(-2);
    expect(await status(USER.MEMBER, MISSING)).toBe(404);
    expect(missing.attrs).toMatchObject({ name: null, restricted: true });
    expect(embed.attrs).toEqual({ src: "https://youtu.be/x" });
    expect(JSON.stringify(nodes.slice(2))).not.toMatch(FORGED_TEXT);
  });

  it("for a reader who may", async () => {
    const { nodesFor, status } = await setUp();
    const nodes = await nodesFor(USER.VIP);

    for (const [index, [label, fileId, type]] of cases.entries()) {
      expect(await status(USER.VIP, fileId), label).toBe(200);
      expect(nodes[index], label).toMatchObject({
        attrs: {
          fileId,
          src: expect.stringMatching(new RegExp(`/files/${fileId}$`)),
        },
        type,
      });
    }
    expect(await status(USER.VIP, MISSING)).toBe(404);
    expect(nodes.at(-2)?.attrs).toMatchObject({ deleted: true, src: null });
  });
});

describe("one page of records with different rules", () => {
  it("answers each parent of a shared file by its own rules, in order", async () => {
    const OPEN_ARTICLE = 25;
    const world = await createAccessWorld();
    await world.memory.db.insert(accessArticles.table).values({
      attachment: FILE.PDF,
      board: BOARD.OPEN,
      id: OPEN_ARTICLE,
      publishedAt: new Date("2026-09-01T10:00:00.000Z"),
      slug: "open-article",
      status: "published",
      title: "Open article",
    });
    const ids = [OPEN_ARTICLE, ARTICLE, OPEN_ARTICLE];

    const rows = (await protectContentPublicRowFiles(
      world.contextFor(USER.MEMBER),
      testAccessArticleContentType,
      ids.map(id => ({ ...row(), id })),
    )) as ReturnType<typeof row>[];

    expect(rows.map(({ id }) => id)).toEqual(ids);
    for (const { attachment, body, id } of rows) {
      const status = await downloadStatus(
        world,
        accessArticles,
        USER.MEMBER,
        id,
        FILE.PDF,
      );
      if (id === ARTICLE) {
        expect(status).toBe(403);
        expect(attachment).toMatchObject({ name: "", restricted: true });
        expect(body.content[0].attrs).toMatchObject({ restricted: true });
      } else {
        expect(status).toBe(200);
        const url = expect.stringContaining(
          `/access-articles/${id}/files/${FILE.PDF}`,
        );
        expect(attachment).toMatchObject({ name: "a.pdf", url });
        expect(body.content[0].attrs).toMatchObject({ src: url });
      }
    }
  });
});

/** Written by members, with files outside its text. */
const uploadContentType = defineContentType({
  id: "test.member-upload",
  tableName: "test_member_uploads",
  publication: true,
  fields: {
    slug: field.slug({ generated: true }),
    author: field.user(),
    attachment: field.file({ maxBytes: 10_000, nullable: true }),
    gallery: field.file({ maxBytes: 10_000, multiple: true }),
    body: field.richText({ nullable: true }),
  },
  publicApi: {
    path: "member-uploads",
    fields: ["id", "slug", "attachment", "gallery", "body"],
  },
  publicWrite: {
    ownership: { field: "author" },
    create: { fields: ["body"], status: "published" },
  },
});

describe("a private file somebody else uploaded", () => {
  const { IMAGE, OWN, PDF } = ARCHIVE_FILE;

  const setUp = async () => {
    const archive = await createArchive();
    await archive.db
      .update(core_files)
      .set({ metadata: { placeholder: "stored-thumbhash" } })
      .where(inArray(core_files.id, [IMAGE, OWN, PDF]));
    // `OWN` is another member's upload; the other two are nobody's.
    const topic = await archive.addTopic({
      author: USER.VIP,
      body: {
        content: documentWith(PDF, IMAGE, OWN).content.map(node =>
          "attrs" in node && node.attrs.fileId === IMAGE
            ? { ...node, type: "image" }
            : node,
        ),
        type: "doc",
      },
    });

    return {
      ...archive,
      attrsFor: async (user: number) =>
        nodesOf(
          await archiveTopics
            .publicService?.(archive.contextFor(user))
            .findById(topic),
        )
          .slice(1)
          .map(node => node.attrs),
      confirm: async (fileId: number) =>
        await archive.transaction(
          async tx =>
            await bindContentAttachment(
              archive.c,
              tx,
              {
                contentTypeId: "test.archive-topic",
                field: "body",
                itemId: topic,
              },
              fileId,
            ),
        ),
      status: async (user: number, fileId: number) =>
        await downloadStatus(archive, archiveTopics, user, topic, fileId),
      topic,
    };
  };

  it("shows nothing about itself until it is confirmed", async () => {
    const { attrsFor, confirm, status } = await setUp();
    const restricted = {
      fileId: null,
      mimeType: null,
      name: null,
      restricted: true,
      size: null,
      src: null,
    };

    for (const user of [USER.MEMBER, USER.VIP]) {
      expect(await attrsFor(user)).toEqual([
        restricted,
        restricted,
        restricted,
      ]);
      for (const fileId of [PDF, IMAGE, OWN]) {
        expect(await status(user, fileId)).toBe(404);
      }
    }

    await confirm(PDF);
    await confirm(IMAGE);

    expect(await attrsFor(USER.VIP)).toMatchObject([
      { fileId: PDF, src: expect.stringMatching(/files\/70$/) },
      {
        fileId: IMAGE,
        placeholder: "stored-thumbhash",
        src: expect.stringMatching(/files\/71$/),
      },
      restricted,
    ]);
    // Confirming says where a file comes from, never who may download it.
    expect(await attrsFor(USER.MEMBER)).toMatchObject([
      restricted,
      { fileId: IMAGE },
      restricted,
    ]);
    expect(await status(USER.MEMBER, PDF)).toBe(403);
  });

  it("follows its topic into a restricted forum", async () => {
    const { attrsFor, confirm, db, status, topic } = await setUp();
    await confirm(PDF);
    const moveTo = async (board: number) =>
      await db
        .update(archiveTopics.table)
        .set({ board })
        .where(eq(archiveTopics.table.id, topic));

    await moveTo(BOARD.OPEN);
    expect((await attrsFor(USER.MEMBER))[0]).toMatchObject({ fileId: PDF });
    expect(await status(USER.MEMBER, PDF)).toBe(200);

    await moveTo(BOARD.READERS);
    expect((await attrsFor(USER.MEMBER))[0]).toMatchObject({
      name: null,
      restricted: true,
    });
    expect(await status(USER.MEMBER, PDF)).toBe(403);
  });

  it("stays hidden in a file field, or named in an unusual way", async () => {
    const { c, contextValues } = await createArchive();
    const uploads = createContentModel(uploadContentType);
    const { core } = contextValues(null) as {
      core: { contentModels: { model: unknown; pluginId: string }[] };
    };
    core.contentModels.push({ model: uploads, pluginId: ACCESS_PLUGIN_ID });
    await c
      .get("db")
      .insert(uploads.table)
      .values([
        { author: USER.MEMBER, id: 1, slug: "own" },
        { author: USER.VIP, id: 2, slug: "foreign" },
      ] as never);
    const upload = { id: OWN, mimeType: "application/pdf", name: "72.pdf" };
    const body = {
      // The download route finds a file in a list of ids too.
      content: [
        { attrs: { fileId: [OWN], name: "72.pdf" }, type: "attachment" },
      ],
      type: "doc",
    };

    const [own, foreign] = await protectContentPublicRowFiles(
      c,
      uploadContentType,
      [1, 2].map(id => ({
        attachment: { ...upload, size: 3, url: "private" },
        body,
        gallery: [{ ...upload, size: 3, url: "private" }],
        id,
      })),
    );

    expect(own).toMatchObject({
      attachment: {
        name: "72.pdf",
        url: expect.stringMatching(/1\/files\/72$/),
      },
      gallery: [{ name: "72.pdf" }],
    });
    expect(foreign).toMatchObject({
      attachment: { name: "", restricted: true, url: "" },
      body: { content: [{ attrs: { name: null, restricted: true } }] },
      gallery: [{ name: "", restricted: true, url: "" }],
    });
  });

  it("is looked up once for a whole page", async () => {
    const { addTopic, c, db } = await createArchive();
    const select = vi.spyOn(db, "select");
    const queriesFor = async (count: number) => {
      const ids: number[] = [];
      for (let index = 0; index < count; index++) {
        ids.push(await addTopic({ author: USER.VIP }));
      }
      select.mockClear();
      await protectContentPublicRowFiles(
        c,
        archiveTopics.definition,
        ids.map(id => ({ body: documentWith(PDF, OWN), id })),
      );

      return select.mock.calls.length;
    };

    // The first page also fills the caches for permissions and rules.
    await queriesFor(1);
    expect(await queriesFor(20)).toBe(await queriesFor(1));
  });
});
