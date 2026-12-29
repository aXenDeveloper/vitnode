import type { Table } from "drizzle-orm";

import { OpenAPIHono } from "@hono/zod-openapi";
import { eq, getTableName, is, Table as DrizzleTable } from "drizzle-orm";
import { vi } from "vitest";

import type { RichTextNode } from "@/content/rich-text/document";
import type { ContentEditorialOutcome } from "@/content/server/editorial-service";
import type { ContentMaintenanceHandler } from "@/content/server/historical-maintenance";
import type { AnyContentTypeDefinition } from "@/content/types";
import type { SearchIndexer, SearchProviderApiPlugin } from "@/models/search";
import type { ServerContext } from "@/server-context";

import { VitNodeAPI } from "@/config";
import { defineContentContainer } from "@/content/containers/define";
import { defineContentType } from "@/content/define";
import { field } from "@/content/fields";
import { contentEditorialEffects } from "@/content/server/editorial-effects";
import { createContentModel } from "@/content/server/model";
import { buildContentAdminModule } from "@/content/server/module";
import { buildContentNotifications } from "@/content/server/notifications/define";
import { buildContentPublicModule } from "@/content/server/public-module";
import { core_content_containers } from "@/database/content-containers";
import { core_content_follows } from "@/database/content-follows";
import { core_files } from "@/database/files";
import { core_notification_events } from "@/database/notifications";
import { core_queue } from "@/database/queue";
import { core_roles } from "@/database/roles";
import { core_user_follows } from "@/database/user-follows";
import { core_users } from "@/database/users";
import { buildModule } from "@/lib/module";
import { buildApiPlugin } from "@/lib/plugin";
import { contentMentionsQueueTask } from "@/modules/content/tasks/content-mentions.task";
import { contentNotificationsQueueTask } from "@/modules/content/tasks/content-notifications.task";
import { processQueueTasks } from "@/modules/queue/lib/process-queue-tasks";
import { withServerContext } from "@/server-context";
import { testManifest } from "@/tests/manifest";
import { createMemoryDb } from "@/tests/memory-db";
import { buildApiConfig } from "@/vitnode.config";

/**
 * A discussion board shaped like the first-party forum, registered by a plugin
 * and opened with `withServerContext`, so an import runs through the same
 * registries, queue and event bus as in an installation. Slugs have no
 * `idPrefix`: the in-memory database has no sequences.
 */
export const IMPORT_PLUGIN_ID = "@vitnode/example";

export const importBoards = defineContentContainer({
  id: "test.import-boards",
  follow: true,
  publicApi: { path: "import-boards" },
});

export const importTopicContentType = defineContentType({
  id: "test.import-topic",
  tableName: "test_import_topics",
  publication: true,
  visibility: true,
  close: true,
  follow: true,
  editorial: true,
  autoTranslate: { fields: ["title", "body"] },
  fields: {
    title: field.text({ required: true, maxLength: 200 }),
    slug: field.slug({ source: "title" }),
    body: field.richText({ attachmentBindings: true, required: true }),
    author: field.user({ historicalAttribution: true }),
    board: field.container({ definition: importBoards, required: true }),
  },
  publicApi: {
    path: "import-topics",
    fields: ["id", "title", "slug", "body", "board", "publishedAt"],
    people: ["author"],
  },
  publicWrite: {
    ownership: { field: "author" },
    create: { fields: ["title", "body", "board"], status: "published" },
    update: { fields: ["title", "body"] },
  },
  search: {
    titleField: "title",
    contentFields: ["body"],
    authorField: "author",
    pathTemplate: "/topics/{slug}",
  },
  admin: { titleField: "title" },
});

export const importReplyContentType = defineContentType({
  id: "test.import-reply",
  tableName: "test_import_replies",
  publication: true,
  visibility: true,
  editorial: true,
  fields: {
    slug: field.slug({ generated: true }),
    body: field.richText({ attachmentBindings: true, required: true }),
    author: field.user({ historicalAttribution: true }),
    topic: field.relation({
      target: () => importTopicContentType,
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
    path: "import-replies",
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

/** No revisions, so it uses the plain service. */
export const importNoteContentType = defineContentType({
  id: "test.import-note",
  tableName: "test_import_notes",
  idStrategy: "bigint",
  publication: true,
  visibility: true,
  fields: { title: field.text({ required: true, maxLength: 200 }) },
});

/** Neither publication, visibility nor closing. */
export const importLabelContentType = defineContentType({
  id: "test.import-label",
  tableName: "test_import_labels",
  fields: { title: field.text({ required: true, maxLength: 200 }) },
});

export const importTopics = createContentModel(importTopicContentType);
export const importReplies = createContentModel(importReplyContentType, {
  references: { topic: () => importTopics.table.id },
});
export const importNotes = createContentModel(importNoteContentType);
export const importLabels = createContentModel(importLabelContentType);

const messages = {
  comment: "test.comment",
  followed: "test.followed",
  label: "test.label",
  published: "test.published",
  reply: "test.reply",
};

interface ImportInstallationOptions {
  /** Origins to tell about changed pages. */
  contentRevalidateOrigins?: string[];
  /** Wraps the database the installation gets, to watch or break statements. */
  database?: (db: object) => object;
  /** What the plugin refreshes for imported records. */
  maintenance?: ContentMaintenanceHandler[];
  /**
   * An engine that mirrors the search table. With one, search writes are real;
   * without one they stop at the model and only `spies.search` sees them.
   */
  searchEngine?: SearchProviderApiPlugin;
  /** Collections a rebuild reads after the board's own. */
  searchIndexers?: SearchIndexer[];
}

/**
 * For `createImportInstallation({ database })`: `outside` lists every statement
 * sent past an open transaction. A second connection would wait for the pool
 * the first one holds, and wouldn't see what it wrote.
 */
export const watchTransactions = () => {
  let depth = 0;
  const outside: string[] = [];

  return {
    database: (db: object): object =>
      new Proxy(db, {
        get: (target, property) => {
          const value: unknown = Reflect.get(target, property);
          if (typeof value !== "function") return value;

          return (...args: unknown[]): unknown => {
            if (depth > 0) {
              const [table] = args;
              outside.push(
                `${String(property)} ${is(table, DrizzleTable) ? getTableName(table) : ""}`,
              );
            }
            if (property !== "transaction") {
              return Reflect.apply(value, target, args);
            }

            depth++;
            return (
              Reflect.apply(value, target, args) as Promise<unknown>
            ).finally(() => {
              depth--;
            });
          };
        },
      }),
    outside,
  };
};

const importPlugin = ({
  maintenance: contentMaintenance = [],
  searchIndexers = [],
}: Pick<ImportInstallationOptions, "maintenance" | "searchIndexers">) =>
  buildApiPlugin({
    contentMaintenance,
    contentNotifications: [
      buildContentNotifications({
        content: importTopicContentType,
        rules: {
          newTopics: {
            id: "test.board_topic",
            messages,
            preset: "containerPublication",
            recipients: { authorField: "author" },
            target: ({ content }) => `/topics/${content.slug}`,
          },
          memberTopics: {
            id: "test.member_topic",
            messages,
            preset: "authorPublication",
            recipients: { authorField: "author" },
            target: ({ content }) => `/topics/${content.slug}`,
          },
        },
      }),
      buildContentNotifications({
        content: importReplyContentType,
        root: importTopicContentType,
        rules: {
          replies: {
            id: "test.topic_reply",
            messages,
            preset: "threadReply",
            recipients: {
              authorField: "author",
              rootAuthorField: "author",
              rootFollowers: true,
            },
            target: ({ content }) => `/replies/${content.slug}`,
          },
        },
      }),
    ],
    manifest: testManifest(IMPORT_PLUGIN_ID),
    modules: [
      buildModule({
        modules: [
          buildContentAdminModule({
            containers: [importBoards],
            contentTypes: [
              importTopics,
              importReplies,
              importNotes,
              importLabels,
            ],
            pluginId: IMPORT_PLUGIN_ID,
          }),
        ],
        name: "admin",
        pluginId: IMPORT_PLUGIN_ID,
        routes: [],
      }),
      buildContentPublicModule({
        containers: [importBoards],
        contentTypes: [importTopics, importReplies],
        pluginId: IMPORT_PLUGIN_ID,
      }),
      buildModule({
        name: "others",
        pluginId: IMPORT_PLUGIN_ID,
        routes: [],
        searchIndexers,
      }),
    ],
  });

export const MEMBER = {
  AUTHOR: 3,
  /** Follows the author. */
  FAN: 8,
  MODERATOR: 7,
  NEWCOMER: 11,
  /** Follows the board. */
  WATCHER: 9,
} as const;
export const IMPORT_BOARD = 7;
/** A private file nobody in the discussions uploaded. */
export const IMPORT_FILE = 50;

const LONG_AGO = new Date("2010-01-01T00:00:00.000Z");

const seed = (): [Table, readonly object[]][] => [
  [
    core_roles,
    [
      {
        allowEditOwnContent: true,
        allowMentions: true,
        id: 1,
        maxMentionsPerItem: 20,
      },
    ],
  ],
  [
    core_users,
    Object.values(MEMBER).map(id => ({
      allowFollowers: true,
      avatarColor: "000000",
      email: `${id}@example.com`,
      emailVerified: true,
      followersCount: 0,
      followingCount: 0,
      id,
      name: `User ${id}`,
      nameCode: `user-${id}`,
      reputation: 0,
      roleId: 1,
    })),
  ],
  [
    core_content_containers,
    [
      {
        definitionId: importBoards.id,
        id: IMPORT_BOARD,
        metadata: {},
        name: "Archive",
        parentId: null,
        pluginId: IMPORT_PLUGIN_ID,
        policies: {},
        position: 0,
        slug: "archive",
        translations: {},
      },
    ],
  ],
  [
    core_files,
    [
      {
        folder: "archive",
        id: IMPORT_FILE,
        key: "50.pdf",
        mimeType: "application/pdf",
        name: "minutes.pdf",
        size: 3,
        userId: null,
        visibility: "private",
      },
    ],
  ],
  [
    core_content_follows,
    [
      {
        contentTypeId: importBoards.id,
        email: "none",
        followedAt: LONG_AGO,
        inApp: true,
        itemId: String(IMPORT_BOARD),
        userId: MEMBER.WATCHER,
      },
    ],
  ],
  [
    core_user_follows,
    [
      {
        email: "none",
        followedAt: LONG_AGO,
        followerId: MEMBER.FAN,
        followingId: MEMBER.AUTHOR,
        inApp: true,
      },
    ],
  ],
];

/** A paragraph that mentions `userIds`, then `nodes`. */
export const mentioning = (
  userIds: readonly number[],
  {
    nodes = [],
    text = "Old words",
  }: { nodes?: RichTextNode[]; text?: string } = {},
) => ({
  content: [
    {
      content: [
        { text, type: "text" as const },
        ...userIds.map(id => ({
          attrs: { id, label: `User ${id}`, nameCode: `user-${id}` },
          type: "mention" as const,
        })),
      ],
      type: "paragraph" as const,
    },
    ...nodes,
  ],
  type: "doc" as const,
});

const openWorld = (
  c: ServerContext,
  memory: ReturnType<typeof createMemoryDb>,
) => {
  const { rows } = memory;
  const topics = importTopics.editorialService?.(c, {
    pluginId: IMPORT_PLUGIN_ID,
  });
  const replies = importReplies.editorialService?.(c, {
    pluginId: IMPORT_PLUGIN_ID,
  });
  if (!topics || !replies) throw new Error("Both types are editorial.");

  const queued = () =>
    rows(core_queue)
      .filter(row => row.status === "pending")
      .map(row => ({
        id: row.id as number,
        name: row.name as string,
        payload: row.payload as Record<string, unknown>,
      }));

  return {
    c,
    /** The follow-ups a route runs once an ordinary write has committed. */
    announce: async (
      model: typeof importReplies | typeof importTopics,
      outcome: unknown,
    ) => {
      if (outcome === null) throw new Error("The record is missing.");
      await contentEditorialEffects(
        c,
        model.definition,
        outcome as ContentEditorialOutcome<AnyContentTypeDefinition>,
        {
          model: model,
          pluginId: IMPORT_PLUGIN_ID,
        },
      );
    },
    db: c.get("db"),
    /** Runs the content tasks like the app's worker, follow-up pages included. */
    drain: async () => {
      for (let next = queued().at(0); next; next = queued().at(0)) {
        await c
          .get("db")
          .update(core_queue)
          .set({ status: "completed" })
          .where(eq(core_queue.id, next.id));
        if (next.name === contentMentionsQueueTask.name) {
          await contentMentionsQueueTask.handler(c, next.payload as never);
        }
        if (next.name === contentNotificationsQueueTask.name) {
          await contentNotificationsQueueTask.handler(c, next.payload as never);
        }
      }
    },
    /** Tasks waiting for the app's worker. */
    queued,
    replies,
    rows,
    /** Every notification stored for delivery so far: its type and who gets it. */
    sent: () =>
      rows(core_notification_events)
        .map(row => [row.type, row.recipientIds] as [string, number[]])
        .filter(([, recipients]) => recipients.length > 0),
    topics,
  };
};

export type ImportWorld = ReturnType<typeof openWorld>;

/** What a write reached outside the database, at each service's own boundary. */
const createImportSpies = () => ({
  /** Asked for the AI ledger, as anything that translates does first. */
  ai: vi.fn(),
  email: vi.fn(async () => await Promise.resolve()),
  events: [] as string[],
  /** Search documents written or removed. */
  search: vi.fn(async () => await Promise.resolve()),
});

/** An installation with the board above: its database, scripts and app. */
export const createImportInstallation = ({
  contentRevalidateOrigins,
  database = db => db,
  searchEngine,
  ...plugin
}: ImportInstallationOptions = {}) => {
  const memory = createMemoryDb(seed());
  const spies = createImportSpies();
  const config = buildApiConfig({
    ai: {
      models: [
        {
          capabilities: ["text", "structured-output"],
          id: "spy",
          model: "spy",
          name: "Spy",
          pricing: { rates: { inputPerMillion: "1", outputPerMillion: "1" } },
        },
      ],
    },
    content: { revalidateOrigins: contentRevalidateOrigins },
    contentModules: {
      [IMPORT_PLUGIN_ID]: { contentTypes: [importTopicContentType] },
    },
    dbProvider: database(memory.db) as never,
    email: { adapter: { sendEmail: spies.email } },
    events: {
      adapter: {
        name: "spy",
        publish: async (_c, { eventId, name }) => {
          spies.events.push(name);

          return await Promise.resolve({
            delivered: 0,
            eventId,
            failures: [],
            status: "delivered" as const,
          });
        },
      },
    },
    metadata: { title: "Archive" },
    plugins: [importPlugin(plugin)],
    search: searchEngine && { adapter: searchEngine },
    // Only asked whether it has a private store.
    storage: { adapter: { private: {} } as never },
  });

  return {
    memory,
    /** Runs `work` in a server context of its own, like one run of a script. */
    script: async <T>(work: (world: ImportWorld) => Promise<T>): Promise<T> =>
      await withServerContext(config, async c => {
        vi.spyOn(c.get("ai"), "ledger").mockImplementation(() => {
          spies.ai();

          // Turned off right after, so nothing plans a translation for real.
          return {
            loadActionSettings: async () => await Promise.resolve(null),
            loadSettings: async () => await Promise.resolve({ enabled: false }),
          } as never;
        });
        if (!searchEngine) {
          const search = c.get("search");
          vi.spyOn(search, "index").mockImplementation(spies.search);
          vi.spyOn(search, "bulkIndex").mockImplementation(spies.search);
          vi.spyOn(search, "delete").mockImplementation(spies.search);
        }

        return await work(openWorld(c, memory));
      }),
    spies,
    /** Starts one process of the app, which has its own caches and locks. */
    startApp: () => {
      const app = new OpenAPIHono();
      VitNodeAPI({ app, vitNodeApiConfig: config });
      app.get("/test/worker", async c => {
        await processQueueTasks(c as never);

        return c.body(null, 204);
      });

      return {
        /** One tick of its queue worker. */
        work: async () => {
          const response = await app.request("/test/worker");
          if (response.status !== 204) throw new Error(await response.text());
        },
      };
    },
  };
};

export type ImportInstallation = ReturnType<typeof createImportInstallation>;

/** Runs `work` in a server context of an installation with the board above. */
export const withImportWorld = async <T>(
  work: (
    world: ImportWorld,
    spies: ReturnType<typeof createImportSpies>,
  ) => Promise<T>,
): Promise<T> => {
  const { script, spies } = createImportInstallation();

  return await script(async world => await work(world, spies));
};
