import type { Context } from "hono";

import type { ContentDatabase } from "@/content/server/service";

import { defineContentType } from "@/content/define";
import { field } from "@/content/fields";
import { createContentModel } from "@/content/server/model";
import { core_files } from "@/database/files";
import { core_languages } from "@/database/languages";
import { core_users } from "@/database/users";
import { resolvePersonalInformationFields } from "@/lib/user-personal-information";
import {
  ACCESS_PLUGIN_ID,
  BOARD,
  createAccessWorld,
  testAccessBoards,
  USER,
} from "@/tests/content-access";

/**
 * Archived discussions on top of the access world: topics filed in a board and
 * their replies, both with a historical author and confirmed attachments, plus
 * a revisionless bigint type, a localized one and a type without either option.
 */
export const archiveTopicContentType = defineContentType({
  id: "test.archive-topic",
  tableName: "test_archive_topics",
  publication: true,
  visibility: true,
  editorial: true,
  fields: {
    title: field.text({ required: true, maxLength: 200 }),
    slug: field.slug({ source: "title" }),
    body: field.richText({ attachmentBindings: true, nullable: true }),
    notes: field.richText({ nullable: true }),
    author: field.user({ historicalAttribution: true }),
    board: field.container({ definition: testAccessBoards, required: true }),
  },
  publicApi: {
    path: "archive-topics",
    fields: ["id", "title", "slug", "body", "notes", "board"],
    people: ["author"],
  },
  publicWrite: {
    ownership: { field: "author" },
    create: { fields: ["title", "body", "board"], status: "published" },
    update: { fields: ["title", "body"] },
  },
});

export const archiveReplyContentType = defineContentType({
  id: "test.archive-reply",
  tableName: "test_archive_replies",
  publication: true,
  visibility: true,
  editorial: true,
  fields: {
    slug: field.slug({ generated: true }),
    body: field.richText({ attachmentBindings: true, nullable: true }),
    author: field.user({ historicalAttribution: true }),
    topic: field.relation({
      target: () => archiveTopicContentType,
      required: true,
      container: true,
      onDelete: "cascade",
    }),
    parent: field.relation({
      self: true,
      nullable: true,
      onDelete: "set null",
    }),
  },
  publicApi: {
    path: "archive-replies",
    fields: ["id", "slug", "body", "topic", "parent"],
    people: ["author"],
  },
  publicWrite: {
    ownership: { field: "author" },
    create: { fields: ["body", "topic", "parent"], status: "published" },
    update: { fields: ["body"] },
  },
  thread: { parent: "parent", root: "topic", maxDepth: 3 },
});

/** No revisions and no audit, so a plain update has no transaction of its own. */
export const archiveNoteContentType = defineContentType({
  id: "test.archive-note",
  tableName: "test_archive_notes",
  idStrategy: "bigint",
  audit: false,
  fields: {
    body: field.richText({ attachmentBindings: true, nullable: true }),
    author: field.user({ historicalAttribution: true }),
  },
});

export const archiveGuideContentType = defineContentType({
  id: "test.archive-guide",
  tableName: "test_archive_guides",
  idStrategy: "uuid",
  localization: { defaultLocale: "en" },
  fields: {
    body: field.richText({
      attachmentBindings: true,
      localized: true,
      required: true,
    }),
    author: field.user({ historicalAttribution: true }),
  },
});

export const archiveTopics = createContentModel(archiveTopicContentType);
export const archiveReplies = createContentModel(archiveReplyContentType, {
  references: { topic: () => archiveTopics.table.id },
});
export const archiveNotes = createContentModel(archiveNoteContentType);
export const archiveGuides = createContentModel(archiveGuideContentType);

export const attributionsOf = (model: {
  provenanceTables: (typeof archiveTopics)["provenanceTables"];
}) => {
  const { attributions, fileBindings } = model.provenanceTables;
  if (!attributions || !fileBindings) throw new Error("Not opted in.");

  return { attributions, fileBindings };
};

/** Files in the archive: private unless the name says otherwise. */
export const ARCHIVE_FILE = {
  IMAGE: 71,
  /** Uploaded by `USER.MEMBER`. */
  OWN: 72,
  /** Nobody's upload. */
  PDF: 70,
  PUBLIC: 73,
} as const;

/** A document whose attachments name `fileIds`. */
export const documentWith = (...fileIds: number[]) => ({
  content: [
    { content: [{ text: "Archived", type: "text" }], type: "paragraph" },
    ...fileIds.map(fileId => ({
      attrs: { fileId, name: "file", src: "file" },
      type: "attachment",
    })),
  ],
  type: "doc" as const,
});

const LIVE = new Date("2026-09-01T10:00:00.000Z");

export const createArchive = async () => {
  const world = await createAccessWorld();
  const { db, rows } = world.memory;
  const { core } = world.contextValues(null) as {
    core: {
      contentModels: { model: unknown; pluginId: string }[];
      personalInformationFields?: unknown;
    };
  };
  core.personalInformationFields = resolvePersonalInformationFields();
  core.contentModels.push(
    ...[archiveTopics, archiveReplies, archiveNotes, archiveGuides].map(
      model => ({ model, pluginId: ACCESS_PLUGIN_ID }),
    ),
  );
  await db.insert(core_languages).values([
    { code: "en", default: true, id: 1, name: "English" },
    { code: "pl", default: false, id: 2, name: "Polski" },
  ]);
  await db.update(core_users).set({ reputation: 0 });
  const file = (id: number, values: object = {}) => ({
    folder: "archive",
    id,
    key: `${id}.pdf`,
    mimeType: "application/pdf",
    name: `${id}.pdf`,
    size: 3,
    visibility: "private",
    ...values,
  });
  await db
    .insert(core_files)
    .values([
      file(ARCHIVE_FILE.PDF),
      file(ARCHIVE_FILE.IMAGE, { mimeType: "image/png" }),
      file(ARCHIVE_FILE.OWN, { userId: USER.MEMBER }),
      file(ARCHIVE_FILE.PUBLIC, { visibility: "public" }),
    ]);

  const c: Context = world.contextFor();
  let next = 100;

  return {
    ...world,
    c,
    db,
    rows,
    addReply: async (values: object) => {
      const id = next++;
      await db.insert(archiveReplies.table).values({
        id,
        publishedAt: LIVE,
        slug: `reply-${id}`,
        status: "published",
        ...values,
      });

      return id;
    },
    addTopic: async (values: object = {}) => {
      const id = next++;
      await db.insert(archiveTopics.table).values({
        board: BOARD.READERS,
        id,
        publishedAt: LIVE,
        slug: `topic-${id}`,
        status: "published",
        title: `Topic ${id}`,
        ...values,
      });

      return id;
    },
    transaction: async <T>(run: (tx: ContentDatabase) => Promise<T>) =>
      await db.transaction(async tx => await run(tx as ContentDatabase)),
  };
};

export type Archive = Awaited<ReturnType<typeof createArchive>>;
