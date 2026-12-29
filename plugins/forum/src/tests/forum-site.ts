import type { SQL, Table } from "drizzle-orm";

import { OpenAPIHono } from "@hono/zod-openapi";
import { VitNodeAPI } from "@vitnode/api/config";
import {
  CONTENT_SYSTEM_ACTOR,
  type ContentDatabase,
  type ContentHistoricalState,
} from "@vitnode/api/content/server";
import { core_analytics_coverage } from "@vitnode/api/database/analytics";
import { core_content_containers } from "@vitnode/api/database/content-containers";
import { core_languages } from "@vitnode/api/database/languages";
import { core_moderators_permissions } from "@vitnode/api/database/moderators";
import { core_roles } from "@vitnode/api/database/roles";
import { core_tags } from "@vitnode/api/database/tags";
import { core_users } from "@vitnode/api/database/users";
import { ANALYTICS_COLLECTED } from "@vitnode/api/lib/analytics/contract";
import { ANALYTICS_COLLECTOR } from "@vitnode/api/lib/analytics/coverage";
import { SessionModel } from "@vitnode/api/models/session";
import {
  type ServerContext,
  withServerContext,
} from "@vitnode/api/server-context";
import { buildApiConfig } from "@vitnode/api/vitnode.config";
import { is, Table as DrizzleTable } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core/dialect";

import { type ForumApiPluginOptions, forumApiPlugin } from "@/config.api";
import { forumContainers } from "@/content/forums";
import { commentContent } from "@/database/comments";
import { forum_topics, topicContent } from "@/database/topics";
import { manifest } from "@/manifest.gen";

type Rows = Record<string, unknown>[];
interface MemoryDb {
  db: object;
  rows: (table: Table) => Rows;
}

// A path of its own, so the plugin isn't compiled with the API's sources.
const source = new URL(
  "../../../../packages/api/src/tests/memory-db.ts",
  import.meta.url,
).href;
const { createMemoryDb } = (await import(source)) as {
  createMemoryDb: (seed: [Table, object[]][]) => MemoryDb;
};

export const ROLE = { GUEST: 2, MEMBER: 1, ROOT: 3 } as const;
export const USER = {
  ANSWERER: 13,
  MODERATOR: 14,
  STARTER: 12,
  VOTER: 11,
} as const;
export const FORUM = {
  /** Best answers on. */
  HELP: 1,
  /** Best answers and new polls off. */
  LOUNGE: 2,
} as const;
/** Tags 1 to this one exist. */
export const TAGS = 25;

export const OLD = new Date("2014-06-01T12:30:00.000Z");
export const REPLIED = new Date("2014-06-02T08:00:00.000Z");
export const DECIDED = new Date("2014-06-03T18:15:00.123Z");
export const PUBLIC = { createdAt: OLD, publishedAt: OLD };

const forum = (id: number, name: string, metadata: object) => ({
  createdAt: OLD,
  definitionId: forumContainers.id,
  id,
  metadata,
  name,
  parentId: null,
  pluginId: manifest.id,
  policies: {},
  position: id,
  slug: name.toLowerCase(),
  translations: {},
  updatedAt: OLD,
});

const seed = (): [Table, object[]][] => [
  [core_languages, [{ code: "en", default: true, id: 1, name: "English" }]],
  [
    core_roles,
    Object.values(ROLE).map(id => ({
      allowEditOwnContent: true,
      default: id === ROLE.MEMBER,
      guest: id === ROLE.GUEST,
      id,
      root: id === ROLE.ROOT,
    })),
  ],
  [
    core_users,
    Object.values(USER).map(id => ({
      avatarColor: "000000",
      email: `${id}@example.com`,
      emailVerified: true,
      id,
      joinedAt: OLD,
      language: "en",
      name: `Member ${id}`,
      nameCode: `member-${id}`,
      reputation: 0,
      roleId: ROLE.MEMBER,
    })),
  ],
  [
    core_moderators_permissions,
    [
      {
        id: 1,
        permissions: [],
        protected: false,
        unrestricted: true,
        userId: USER.MODERATOR,
      },
    ],
  ],
  [
    core_content_containers,
    [
      forum(FORUM.HELP, "Help", { solutions: "enabled" }),
      forum(FORUM.LOUNGE, "Lounge", { polls: false }),
    ],
  ],
  // Collection has been on for a while, so starting the API notes nothing.
  [
    core_analytics_coverage,
    ANALYTICS_COLLECTED.map(series => ({
      endsOn: null,
      owner: ANALYTICS_COLLECTOR,
      series,
      startsOn: "2014-01-01",
    })),
  ],
  [
    core_tags,
    Array.from({ length: TAGS }, (_, index) => ({
      id: index + 1,
      key: `tag-${index + 1}`,
      label: `Tag ${index + 1}`,
      slug: `tag-${index + 1}`,
      status: "active",
    })),
  ],
];

export const paragraph = (text: string) => ({
  content: [
    { content: [{ text, type: "text" as const }], type: "paragraph" as const },
  ],
  type: "doc" as const,
});

/**
 * An installation of the real plugin: its API over HTTP, and scripts beside it.
 * Pass the `memory` of another one to serve the same database with other
 * options.
 */
export const createForumSite = ({
  memory = createMemoryDb(seed()),
  ...options
}: ForumApiPluginOptions & { memory?: MemoryDb } = {}) => {
  const events: string[] = [];
  const outside: string[] = [];
  const dialect = new PgDialect();
  let open = 0;
  const connect = (session: object, inTransaction = false): object =>
    new Proxy(session, {
      get: (target, property) => {
        const value: unknown = Reflect.get(target, property);
        if (typeof value !== "function") return value;

        return (...args: unknown[]): unknown => {
          // The id in a topic's address comes from the table's sequence.
          if (
            property === "execute" &&
            dialect.sqlToQuery(args[0] as SQL).sql.includes("nextval")
          ) {
            return Promise.resolve([
              { id: 101 + memory.rows(forum_topics).length },
            ]);
          }
          if (open > 0 && !inTransaction) outside.push(String(property));
          if (property === "transaction") {
            const [run] = args as [(tx: object) => Promise<unknown>];
            open++;

            return (
              Reflect.apply(value, target, [
                async (tx: object) => await run(connect(tx, true)),
              ]) as Promise<unknown>
            ).finally(() => {
              open--;
            });
          }
          const [table] = args;
          const statement: unknown = Reflect.apply(value, target, args);
          if (
            property !== "insert" ||
            !is(table, DrizzleTable) ||
            table !== (topicContent.table as unknown)
          ) {
            return statement;
          }

          // Drizzle ignores a key that is no column. Tags have a table of
          // their own.
          return new Proxy(statement as object, {
            get: (insert, key) =>
              key === "values"
                ? ({ tags: _tags, ...row }: Record<string, unknown>) =>
                    (insert as { values: (row: object) => unknown }).values(row)
                : Reflect.get(insert, key),
          });
        };
      },
    });

  const config = buildApiConfig({
    dbProvider: connect(memory.db) as never,
    events: {
      adapter: {
        name: "spy",
        publish: async (_c, { eventId, name }) => {
          events.push(name);

          return await Promise.resolve({
            delivered: 0,
            eventId,
            failures: [],
            status: "delivered" as const,
          });
        },
      },
    },
    metadata: { title: "Forum" },
    plugins: [forumApiPlugin(options)],
  });
  const app = new OpenAPIHono().basePath("/api");
  VitNodeAPI({ app, vitNodeApiConfig: config });
  app.get("/test/sign-in/:id", async c => {
    await new SessionModel(c as never).createSessionByUserId(
      Number(c.req.param("id")),
    );

    return c.body(null, 204);
  });
  const cookies = new Map<number, string>();
  const send = async (
    path: string,
    {
      body,
      cookie = "",
      method,
    }: { body?: unknown; cookie?: string; method: string },
  ) =>
    await app.request(`http://localhost:3000/api${path}`, {
      headers: {
        cookie,
        origin: "http://localhost:3000",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const cookieOf = async (userId: number) => {
    const known = cookies.get(userId);
    if (known) return known;
    const response = await send(`/test/sign-in/${userId}`, { method: "GET" });
    const cookie = response.headers
      .getSetCookie()
      .map(value => value.split(";")[0])
      .join("; ");
    cookies.set(userId, cookie);

    return cookie;
  };

  const script = async <T>(work: (c: ServerContext) => Promise<T>) =>
    await withServerContext(config, work);
  /** One transaction of an import script. */
  const inTransaction = async <T>(
    work: (c: ServerContext, tx: ContentDatabase) => Promise<T>,
  ) =>
    await script(
      async c => await c.get("db").transaction(async tx => await work(c, tx)),
    );
  const service = <T>(model: { editorialService?: T }) => {
    if (!model.editorialService) throw new Error("It is editorial.");

    return model.editorialService;
  };

  return {
    events,
    /** A reply of an old topic, public unless `state` says otherwise. */
    importReply: async (
      topic: number,
      {
        parent = null,
        state = { createdAt: REPLIED, publishedAt: REPLIED },
      }: { parent?: null | number; state?: ContentHistoricalState } = {},
    ) =>
      await inTransaction(async (c, tx) => {
        const { row } = await service(commentContent)(c, {
          pluginId: manifest.id,
        }).createHistorical(
          { author: USER.ANSWERER, body: paragraph("Try this"), parent, topic },
          { actor: CONTENT_SYSTEM_ACTOR, state, tx },
        );

        return row.id;
      }),
    importTopic: async ({
      forum: forumId = FORUM.HELP,
      state = PUBLIC,
      tags = [],
    }: {
      forum?: number;
      state?: ContentHistoricalState;
      tags?: number[];
    } = {}) =>
      await inTransaction(async (c, tx) => {
        const { revisionId, row } = await service(topicContent)(c, {
          pluginId: manifest.id,
        }).createHistorical(
          {
            author: USER.STARTER,
            body: paragraph("Which tent for autumn?"),
            forum: forumId,
            tags,
            title: `Old topic ${memory.rows(forum_topics).length}`,
          },
          { actor: CONTENT_SYSTEM_ACTOR, state, tx },
        );

        return { id: row.id, revisionId: revisionId ?? 0 };
      }),
    inTransaction,
    memory,
    /** What was sent past an open transaction since the site was opened. */
    outside,
    /** A request of the running app, as a member or a guest. */
    request: async (
      method: string,
      path: string,
      { as, body }: { as?: number; body?: unknown } = {},
    ) => {
      const response = await send(path, {
        body,
        cookie: as === undefined ? "" : await cookieOf(as),
        method,
      });
      const text = await response.text();

      return {
        body: (text.startsWith("{") ? JSON.parse(text) : text) as Record<
          string,
          unknown
        >,
        status: response.status,
      };
    },
    rows: memory.rows,
    script,
    topicsOf: (c: ServerContext) =>
      service(topicContent)(c, { pluginId: manifest.id }),
  };
};

export type ForumSite = ReturnType<typeof createForumSite>;
