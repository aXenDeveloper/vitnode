import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Archive } from "@/tests/content-provenance";

import { core_files } from "@/database/files";
import { ACCESS_PLUGIN_ID, USER } from "@/tests/content-access";
import {
  ARCHIVE_FILE,
  archiveGuides,
  archiveNotes,
  archiveTopics,
  attributionsOf,
  createArchive,
  documentWith,
} from "@/tests/content-provenance";

import type { ContentAttributionTarget } from "./provenance";
import type { ContentHistoricalAttribution } from "./provenance-input";

import { CONTENT_PROVENANCE_CODES } from "../const";
import { CONTENT_SYSTEM_ACTOR } from "./actor";
import {
  bindContentAttachment,
  resolveContentAttachmentNode,
  setContentHistoricalAttribution,
  unbindContentAttachment,
} from "./provenance";

const BIGINT = "9007199254740993";
const UUID = "0198f6f7-d4a2-7ce1-a2ee-4f5f1f2f3a4b";
const KASIA = { name: "Kasia", type: "guest" } as const;

let archive: Archive;
let topicId: number;

beforeEach(async () => {
  archive = await createArchive();
  topicId = await archive.addTopic({
    body: documentWith(ARCHIVE_FILE.PDF, ARCHIVE_FILE.PUBLIC),
    notes: documentWith(ARCHIVE_FILE.IMAGE),
  });
});

const author = (
  target: Partial<ContentAttributionTarget> = {},
): ContentAttributionTarget => ({
  contentTypeId: "test.archive-topic",
  field: "author",
  itemId: topicId,
  ...target,
});

const set = async (
  attribution: ContentHistoricalAttribution | null,
  options?: { expectedRevision?: number },
  target = author(),
) =>
  await archive.transaction(
    async tx =>
      await setContentHistoricalAttribution(
        archive.c,
        tx,
        target,
        attribution,
        options,
      ),
  );

const body = (target: object = {}) => ({
  ...author({ field: "body" }),
  ...target,
});

const bind = async (
  fileId: number,
  options?: { expectedRevision?: number },
  target = body(),
) =>
  await archive.transaction(
    async tx =>
      await bindContentAttachment(archive.c, tx, target, fileId, options),
  );

const unbind = async (fileId: number, target = body()) =>
  await archive.transaction(
    async tx => await unbindContentAttachment(archive.c, tx, target, fileId),
  );

describe("setContentHistoricalAttribution", () => {
  it("stores a trimmed name once and leaves the record alone", async () => {
    const before = archive.rows(archiveTopics.table);

    await expect(set({ name: "  Kasia ", type: "guest" })).resolves.toEqual({
      current: { attribution: KASIA, revision: 1 },
      status: "applied",
    });
    await expect(set(KASIA)).resolves.toMatchObject({ status: "unchanged" });
    expect(archive.rows(archiveTopics.table)).toEqual(before);
  });

  it.each([
    ["bigint", archiveNotes, "test.archive-note", BIGINT],
    ["uuid", archiveGuides, "test.archive-guide", UUID],
  ])("keeps a %s id exact", async (_strategy, model, contentTypeId, itemId) => {
    await archive.db.insert(model.table).values({ id: itemId });

    await set(KASIA, undefined, author({ contentTypeId, itemId }));

    expect(archive.rows(attributionsOf(model).attributions)).toMatchObject([
      { itemId, name: "Kasia" },
    ]);
  });

  it("goes away with the transaction that wrote it", async () => {
    await expect(
      archive.transaction(async tx => {
        await setContentHistoricalAttribution(archive.c, tx, author(), KASIA);
        await bindContentAttachment(archive.c, tx, body(), ARCHIVE_FILE.PDF);
        throw new Error("rolled back");
      }),
    ).rejects.toThrow("rolled back");

    const { attributions, fileBindings } = attributionsOf(archiveTopics);
    expect(archive.rows(attributions)).toEqual([]);
    expect(archive.rows(fileBindings)).toEqual([]);
  });

  it("refuses a record that has an account", async () => {
    await archive.db
      .update(archiveTopics.table)
      .set({ author: USER.MEMBER })
      .where(eq(archiveTopics.table.id, topicId));

    await expect(set(KASIA)).resolves.toEqual({
      current: null,
      reason: "author_linked",
      status: "conflict",
    });
  });

  it("replaces a different value only for whoever has seen it", async () => {
    await set(KASIA);
    const basia = { name: "Basia", type: "guest" } as const;

    await expect(set(basia)).resolves.toMatchObject({
      current: { attribution: KASIA, revision: 1 },
      reason: "state_changed",
    });
    await expect(set(basia, { expectedRevision: 1 })).resolves.toMatchObject({
      current: { revision: 2 },
      status: "applied",
    });
    await expect(set(KASIA, { expectedRevision: 1 })).resolves.toMatchObject({
      status: "conflict",
    });
  });

  it("doesn't let a replayed import restore a removed name", async () => {
    await expect(set(null)).resolves.toEqual({
      current: null,
      status: "unchanged",
    });
    await set(KASIA);
    await expect(set(null)).resolves.toMatchObject({ status: "applied" });

    await expect(set(KASIA)).resolves.toMatchObject({
      current: { attribution: null },
      reason: "state_changed",
    });
    expect(
      archive.rows(attributionsOf(archiveTopics).attributions),
    ).toMatchObject([{ name: null, state: "withdrawn" }]);
  });

  it.each<[string, ContentHistoricalAttribution | null]>([
    ["a name", KASIA],
    ["another state", { type: "unknown" }],
    ["a removal", null],
  ])("anonymizes for good: %s is refused", async (_label, later) => {
    await set(KASIA);
    await expect(set({ type: "anonymous" })).resolves.toMatchObject({
      status: "applied",
    });

    for (const options of [undefined, { expectedRevision: 2 }]) {
      await expect(set(later, options)).resolves.toEqual({
        current: { attribution: { type: "anonymous" }, revision: 2 },
        reason: "anonymized",
        status: "conflict",
      });
    }
    expect(
      archive.rows(attributionsOf(archiveTopics).attributions)[0].name,
    ).toBeNull();
  });

  it.each([
    ["nothing", "   "],
    ["only invisible characters", "\u200B"],
    ["a control character", "Ka\u0007sia"],
    ["a text-direction override", "Ka\u202Esia"],
    ["a tag", "<b>Kasia</b>"],
    ["an entity", "Kasia &amp; Ola"],
    ["an email address", "kasia@example.com"],
    ["too much", "x".repeat(256)],
  ])(
    "refuses a name that is %s, without repeating it",
    async (_label, name) => {
      const error: unknown = await set({ name, type: "guest" }).catch(
        (reason: unknown) => reason,
      );

      expect(error).toMatchObject({
        code: CONTENT_PROVENANCE_CODES.attributionInvalid,
      });
      if (name.trim().length > 1) {
        expect((error as Error).message).not.toContain(name);
      }
    },
  );

  it.each([
    { email: "kasia@example.com", name: "Kasia", type: "guest" },
    { name: "Kasia", type: "deleted" },
    { type: "admin" },
  ])("refuses %j", async value => {
    await expect(
      set(value as ContentHistoricalAttribution),
    ).rejects.toMatchObject({
      code: CONTENT_PROVENANCE_CODES.attributionInvalid,
    });
  });

  it.each([
    ["contentTypeUnknown", { contentTypeId: "test.missing" }],
    ["fieldUnsupported", { field: "body" }],
    ["fieldUnsupported", { contentTypeId: "test.access-topic", itemId: 11 }],
    ["idInvalid", { itemId: "not-a-number" }],
    ["recordMissing", { itemId: 999 }],
  ] as const)("answers %s for %j", async (key, target) => {
    await expect(set(KASIA, undefined, author(target))).rejects.toMatchObject({
      code: CONTENT_PROVENANCE_CODES[key],
    });
  });
});

describe("bindContentAttachment", () => {
  it("confirms once, and only the place it names", async () => {
    await expect(bind(ARCHIVE_FILE.PDF)).resolves.toEqual({
      current: { revision: 1, revokedAt: null },
      status: "applied",
    });
    await expect(bind(ARCHIVE_FILE.PDF)).resolves.toMatchObject({
      status: "unchanged",
    });
    expect(
      archive.rows(attributionsOf(archiveTopics).fileBindings),
    ).toMatchObject([
      { field: "body", fileId: ARCHIVE_FILE.PDF, itemId: topicId },
    ]);
  });

  it("doesn't let a replayed import restore a withdrawn confirmation", async () => {
    await bind(ARCHIVE_FILE.PDF);
    await expect(unbind(ARCHIVE_FILE.PDF)).resolves.toMatchObject({
      current: { revision: 2 },
      status: "applied",
    });
    await expect(unbind(ARCHIVE_FILE.PDF)).resolves.toMatchObject({
      status: "unchanged",
    });

    await expect(bind(ARCHIVE_FILE.PDF)).resolves.toMatchObject({
      reason: "state_changed",
      status: "conflict",
    });
    await expect(
      bind(ARCHIVE_FILE.PDF, { expectedRevision: 2 }),
    ).resolves.toEqual({
      current: { revision: 3, revokedAt: null },
      status: "applied",
    });
  });

  it.each([
    ["fileMissing", 999, {}],
    ["fileMissing", 1.5, {}],
    ["fileNotPrivate", ARCHIVE_FILE.PUBLIC, {}],
    // In the record, but in another field.
    ["fileNotReferenced", ARCHIVE_FILE.IMAGE, {}],
    ["fieldUnsupported", ARCHIVE_FILE.IMAGE, { field: "notes" }],
    ["localeInvalid", ARCHIVE_FILE.PDF, { locale: "en" }],
  ] as const)("answers %s for file %d in %j", async (key, fileId, target) => {
    await expect(bind(fileId, undefined, body(target))).rejects.toMatchObject({
      code: CONTENT_PROVENANCE_CODES[key],
    });
    expect(archive.rows(attributionsOf(archiveTopics).fileBindings)).toEqual(
      [],
    );
  });

  it("needs a private store to serve the file from", async () => {
    vi.spyOn(
      archive.c.get("storage") as { supportsPrivateFiles: () => boolean },
      "supportsPrivateFiles",
    ).mockReturnValue(false);

    await expect(bind(ARCHIVE_FILE.PDF)).rejects.toMatchObject({
      code: CONTENT_PROVENANCE_CODES.privateStorageUnavailable,
    });
  });

  it("keeps the languages of a localized field apart", async () => {
    await archive.db.insert(archiveGuides.table).values({ id: UUID });
    await archive.db.insert(archiveGuides.translationTable as never).values({
      body: documentWith(ARCHIVE_FILE.PDF),
      itemId: UUID,
      languageId: 1,
    });
    const guide = { contentTypeId: "test.archive-guide", itemId: UUID };

    await expect(
      bind(ARCHIVE_FILE.PDF, undefined, body(guide)),
    ).rejects.toMatchObject({ code: CONTENT_PROVENANCE_CODES.localeInvalid });
    await expect(
      bind(ARCHIVE_FILE.PDF, undefined, body({ ...guide, locale: "pl" })),
    ).rejects.toMatchObject({
      code: CONTENT_PROVENANCE_CODES.translationMissing,
    });
    await expect(
      bind(ARCHIVE_FILE.PDF, undefined, body({ ...guide, locale: "en" })),
    ).resolves.toMatchObject({ status: "applied" });
    expect(
      archive.rows(attributionsOf(archiveGuides).fileBindings),
    ).toMatchObject([{ itemId: UUID, languageId: 1 }]);
  });
});

describe("importing a text with somebody else's file", () => {
  const { PDF, PUBLIC } = ARCHIVE_FILE;
  const resolve = async (fileId: number) =>
    await archive.transaction(
      async tx => await resolveContentAttachmentNode(archive.c, tx, fileId),
    );

  it("describes the file from its own record, without an address", async () => {
    await expect(resolve(PDF)).resolves.toEqual({
      node: {
        attrs: {
          fileId: PDF,
          mimeType: "application/pdf",
          name: "70.pdf",
          size: 3,
          src: null,
        },
        type: "attachment",
      },
      status: "ready",
    });
  });

  it.each([
    ["fileMissing", 999],
    ["fileMissing", -1],
    // A source's id, which Postgres would refuse as an integer.
    ["fileMissing", 2 ** 40],
    ["fileNotPrivate", PUBLIC],
  ] as const)("refuses with %s for file %d", async (key, fileId) => {
    await expect(resolve(fileId)).resolves.toEqual({
      code: CONTENT_PROVENANCE_CODES[key],
      status: "refused",
    });
  });

  it("refuses when no storage could serve it privately", async () => {
    vi.spyOn(
      archive.c.get("storage") as { supportsPrivateFiles: () => boolean },
      "supportsPrivateFiles",
    ).mockReturnValue(false);

    await expect(resolve(PDF)).resolves.toEqual({
      code: CONTENT_PROVENANCE_CODES.privateStorageUnavailable,
      status: "refused",
    });
  });

  it("leaves no text behind when the file can't be confirmed", async () => {
    const before = archive.rows(archiveTopics.table);
    const topics = archiveTopics.editorialService?.(archive.c, {
      pluginId: ACCESS_PLUGIN_ID,
    });

    await expect(
      archive.transaction(async tx => {
        const attachment = await resolveContentAttachmentNode(
          archive.c,
          tx,
          PDF,
        );
        if (attachment.status === "refused") throw new Error(attachment.code);
        const topic = await topics?.createHistorical(
          {
            board: before[0].board as number,
            body: { content: [attachment.node], type: "doc" },
            title: "With a file",
          },
          {
            actor: CONTENT_SYSTEM_ACTOR,
            state: {
              createdAt: new Date("2014-06-01T12:30:00.000Z"),
              publishedAt: new Date("2014-06-01T12:30:00.000Z"),
            },
            tx,
          },
        );
        expect(archive.rows(archiveTopics.table)).toHaveLength(2);
        await tx
          .update(core_files)
          .set({ visibility: "public" })
          .where(eq(core_files.id, PDF));
        await bindContentAttachment(
          archive.c,
          tx,
          body({ itemId: topic?.row.id }),
          PDF,
        );
      }),
    ).rejects.toMatchObject({ code: CONTENT_PROVENANCE_CODES.fileNotPrivate });

    expect(archive.rows(archiveTopics.table)).toEqual(before);
    expect(archive.rows(attributionsOf(archiveTopics).fileBindings)).toEqual(
      [],
    );
  });
});
