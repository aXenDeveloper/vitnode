import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { FollowDelivery } from "@/lib/notifications/follow";
import type { EnvVitNode } from "@/middlewares/global.middleware";
import type { ContentNotificationIntent } from "@/modules/content/tasks/content-notifications.task";
import type { PostgresTestSchema } from "@/tests/postgres";

import { CONTENT_QUEUE_TASK_NOTIFICATIONS } from "@/content/const";
import { core_content_follows } from "@/database/content-follows";
import { core_languages } from "@/database/languages";
import {
  core_notification_deliveries,
  core_notification_events,
  core_notification_receipts,
  core_notifications,
} from "@/database/notifications";
import { core_queue } from "@/database/queue";
import { core_roles } from "@/database/roles";
import { core_users } from "@/database/users";
import { createNotificationRegistry } from "@/lib/notifications/registry";
import { buildApiPlugin } from "@/lib/plugin";
import { resolvePersonalInformationFields } from "@/lib/user-personal-information";
import { NotificationsModel } from "@/models/notifications";
import {
  drainNotificationEmails,
  planNotificationDigests,
} from "@/models/notifications/email";
import {
  getFollowPreferences,
  updateFollowPreferences,
} from "@/models/notifications/follow-preferences";
import { updateNotificationPreferences } from "@/models/notifications/preferences";
import { QUEUE_NOTIFICATIONS_EMAIL } from "@/models/notifications/shared";
import { QueueModel } from "@/models/queue";
import { contentNotificationsQueueTask } from "@/modules/content/tasks/content-notifications.task";
import {
  notificationsEmailTask,
  notificationsFanoutTask,
} from "@/modules/notifications/tasks/notifications.task";
import { processQueueTasks } from "@/modules/queue/lib/process-queue-tasks";
import { createTestCache } from "@/tests/cache";
import {
  followComments,
  followTopics,
  testFollowCommentContentType,
  testFollowTopicContentType,
} from "@/tests/content-notification-fixtures";
import { testManifest } from "@/tests/manifest";
import { createPostgresTestSchema, POSTGRES_TEST_URL } from "@/tests/postgres";

import { defineContentType } from "../define";
import { field } from "../fields";
import {
  autoFollowContent,
  CONTENT_FOLLOWERS_LIST_PAGE_SIZE,
  followContent,
  readContentFollow,
  unfollowContent,
} from "./follows";
import { createContentModel } from "./model";
import { buildContentNotifications } from "./notifications/define";
import {
  CONTENT_FOLLOWER_PAGE_SIZE,
  processContentNotificationIntent,
} from "./notifications/process";
import { createContentNotificationRegistry } from "./notifications/registry";
import { buildContentPublicRoutes } from "./public-routes";
import { createContentPublicWriteService } from "./public-write-service";

const PLUGIN_ID = "@vitnode/ftest";

const TOPIC_AUTHOR = 1;
const COMMENTER = 2;
const REPLIER = 3;
const FOLLOWER = 4;
const OTHER_FOLLOWER = 5;
const USERS = [TOPIC_AUTHOR, COMMENTER, REPLIER, FOLLOWER, OTHER_FOLLOWER];
/** Enough followers for a second follower page; they only ever follow. */
const CROWD = Array.from(
  { length: CONTENT_FOLLOWER_PAGE_SIZE + 1 },
  (_, index) => 1000 + index,
);

const REPLY_TYPE = "ftest.comment_reply";
const TOPIC = testFollowTopicContentType.id;

/** Replies wait as drafts: writing one is not replying yet. */
const testFollowDraftCommentContentType = defineContentType({
  id: "ftest.draft-comment",
  tableName: "ftest_draft_comments",
  publication: true,
  fields: {
    slug: field.slug({ generated: true }),
    body: field.text({ required: true, maxLength: 2000 }),
    author: field.user({ nullable: true, onDelete: "set null" }),
    topic: field.relation({
      target: () => testFollowTopicContentType,
      required: true,
      onDelete: "cascade",
    }),
    parent: field.relation({
      self: true,
      nullable: true,
      onDelete: "set null",
    }),
  },
  publicApi: {
    path: "ftest-draft-comments",
    fields: ["id", "slug", "body", "topic", "parent", "publishedAt"],
  },
  publicWrite: {
    ownership: { field: "author" },
    create: { fields: ["body", "topic", "parent"] },
  },
  thread: { parent: "parent", root: "topic", maxDepth: 4 },
});
const draftComments = createContentModel(testFollowDraftCommentContentType, {
  references: { topic: () => followTopics.table.id },
});

const commentNotifications = buildContentNotifications({
  content: testFollowCommentContentType,
  root: testFollowTopicContentType,
  rules: {
    replies: {
      id: REPLY_TYPE,
      preset: "threadReply",
      email: true,
      recipients: {
        authorField: "author",
        rootAuthorField: "author",
        rootFollowers: true,
      },
      messages: {
        label: "ftest.reply.label",
        comment: "ftest.reply.comment",
        reply: "ftest.reply.reply",
        followed: "ftest.reply.followed",
      },
      target: ({ content, root }) => `/topics/${root.id}#comment-${content.id}`,
    },
  },
});

const contentModels = [followTopics, followComments, draftComments].map(
  model => ({ model, pluginId: PLUGIN_ID }),
);

const plugin = buildApiPlugin({
  manifest: testManifest(PLUGIN_ID),
  modules: [],
  contentNotifications: [commentNotifications],
});

const core = {
  contentModels,
  personalInformationFields: resolvePersonalInformationFields(),
  contentNotifications: createContentNotificationRegistry(
    (plugin.contentNotifications ?? []).map(config => ({
      config,
      pluginId: PLUGIN_ID,
    })),
    contentModels,
  ),
  email: { adapter: {} },
  notifications: createNotificationRegistry(
    (plugin.notificationTypes ?? []).map(definition => ({
      definition,
      pluginId: PLUGIN_ID,
    })),
  ),
  queue: [
    contentNotificationsQueueTask,
    notificationsFanoutTask,
    notificationsEmailTask,
  ].map(task => ({ ...task, module: "test", pluginId: "@vitnode/core" })),
};

const log = {
  debug: async () => {},
  error: async () => {},
  warn: async () => {},
};

const i18n = {
  getTranslator: async () => await Promise.resolve((key: string) => key),
  resolveLocale: () => "en",
  resolveSupportedLocale: () => "en",
};

/** Records what would be sent, by recipient address. */
const sent: string[] = [];
const email = {
  build: async (args: { subject: string; to: string }) =>
    await Promise.resolve(args),
  deliver: async (built: { to: string }) => {
    sent.push(built.to);

    return await Promise.resolve({ id: `message-${sent.length}` });
  },
  flushAfterResponse: () => undefined,
};

const ON: FollowDelivery = { email: "none", inApp: true };

type TestContext = Context<EnvVitNode>;

describe.skipIf(!POSTGRES_TEST_URL)("content follows on PostgreSQL", () => {
  let schema: PostgresTestSchema;
  const cache = createTestCache();

  /** Everything the services, the routes and the workers read. */
  const provide = (c: TestContext, userId: null | number) => {
    c.set("db", schema.db as never);
    c.set("core", core as never);
    c.set("cache", cache);
    c.set("log", log);
    c.set("realtime", { sendToUsers: () => undefined } as never);
    c.set("events", { emit: async () => {} } as never);
    c.set("i18n", i18n as never);
    c.set("email", email as never);
    c.set("admin", null);
    c.set("plugin", { id: PLUGIN_ID });
    c.set(
      "user",
      userId === null
        ? null
        : ({ id: userId, language: "en", name: `user${userId}` } as never),
    );
    const queue = new QueueModel(c);
    // Emails go out only through `sendEmails()`, so a test can change its
    // mind between queueing and sending.
    const dispatch = queue.dispatch.bind(queue);
    vi.spyOn(queue, "dispatch").mockImplementation(async (task, ...rest) =>
      task.name === QUEUE_NOTIFICATIONS_EMAIL
        ? { deduplicated: true, id: null }
        : await dispatch(task, ...rest),
    );
    c.set("queue", queue);
    const notifications = new NotificationsModel(c);
    vi.spyOn(notifications, "flushAfterResponse").mockImplementation(
      () => undefined,
    );
    c.set("notifications", notifications);
  };

  const contextAs = async (userId: null | number): Promise<TestContext> => {
    let captured: TestContext | undefined;
    const app = new Hono<EnvVitNode>();
    app.get("/", c => {
      provide(c, userId);
      captured = c;

      return c.body(null, 204);
    });
    await app.request("/");
    if (!captured) throw new Error("no context");

    return captured;
  };

  /** Runs every due intent, follower page and fan-out to the end. */
  const drain = async () => {
    await processQueueTasks(await contextAs(null), {
      lockKey: `test-queue:${Math.random()}`,
    });
  };

  const sendEmails = async (now = new Date()) =>
    await drainNotificationEmails(await contextAs(null), { now });

  /** Moves the frozen clock on, so the next write happens strictly later. */
  const tick = (ms = 1000) => {
    vi.setSystemTime(Date.now() + ms);
  };

  const keyOf = (userId: number, topic: number) => ({
    contentTypeId: TOPIC,
    itemId: topic,
    userId,
  });

  const follow = async (
    userId: number,
    topic: number,
    delivery?: FollowDelivery,
  ) => await followContent(schema.db, keyOf(userId, topic), { delivery });

  const followRow = async (userId: number, topic: number) =>
    (
      await schema.db
        .select({
          email: core_content_follows.email,
          followedAt: core_content_follows.followedAt,
          inApp: core_content_follows.inApp,
          unfollowedAt: core_content_follows.unfollowedAt,
        })
        .from(core_content_follows)
        .where(
          and(
            eq(core_content_follows.userId, userId),
            eq(core_content_follows.contentTypeId, TOPIC),
            eq(core_content_follows.itemId, String(topic)),
          ),
        )
    ).at(0);

  const setFollowDefaults = async (
    userId: number,
    defaultDelivery: FollowDelivery,
    autoFollowOnReply = true,
  ) => {
    await updateFollowPreferences(schema.db, userId, {
      autoFollowOnReply,
      defaultDelivery,
    });
  };

  let titles = 0;
  const createTopic = async ({
    author = TOPIC_AUTHOR,
    publish = true,
  }: { author?: null | number; publish?: boolean } = {}): Promise<number> => {
    const service = followTopics.service(await contextAs(author));
    titles += 1;

    return await schema.db.transaction(async tx => {
      const row = await service.create(
        { author, title: `Topic ${titles}` },
        { tx },
      );
      if (publish) await service.publish(row.id, { tx });

      return row.id;
    });
  };

  const topicService = async () =>
    followTopics.service(await contextAs(TOPIC_AUTHOR));

  /** A comment published through the service, as an editor would. */
  const createComment = async ({
    author,
    parent = null,
    topic,
  }: {
    author: number;
    parent?: null | number;
    topic: number;
  }): Promise<number> => {
    const service = followComments.service(await contextAs(author));

    return await schema.db.transaction(async tx => {
      const row = await service.create(
        { author, body: "Hello", parent, topic },
        { tx },
      );
      await service.publish(row.id, { tx });

      return row.id;
    });
  };

  /** A member's reply through the public write path. */
  const reply = async (
    userId: number,
    values: { parent?: null | number; topic: number },
    model: typeof draftComments | typeof followComments = followComments,
  ) =>
    await createContentPublicWriteService({
      c: await contextAs(userId),
      model: model as typeof followComments,
      pluginId: PLUGIN_ID,
    }).create({ body: "Me too", parent: null, ...values });

  const intents = async () =>
    (
      await schema.db
        .select({ payload: core_queue.payload, status: core_queue.status })
        .from(core_queue)
        .where(eq(core_queue.name, CONTENT_QUEUE_TASK_NOTIFICATIONS))
        .orderBy(asc(core_queue.id))
    ).map(row => row.payload as ContentNotificationIntent);

  const followerPages = async () =>
    (await intents()).filter(
      intent => intent.trigger === "firstPublicationFollowers",
    );

  const events = async () =>
    (
      await schema.db
        .select({
          data: core_notification_events.data,
          idempotencyKey: core_notification_events.idempotencyKey,
          recipientIds: core_notification_events.recipientIds,
        })
        .from(core_notification_events)
        .orderBy(asc(core_notification_events.id))
    ).map(event => ({
      ...event,
      relation: (event.data as { relation: string }).relation,
    }));

  const items = async (userId: number) =>
    await schema.db
      .select()
      .from(core_notifications)
      .where(eq(core_notifications.userId, userId));

  const receipts = async (userId: number) =>
    await schema.db
      .select({
        emailDeliveryId: core_notification_receipts.emailDeliveryId,
        emailPending: core_notification_receipts.emailPending,
      })
      .from(core_notification_receipts)
      .where(eq(core_notification_receipts.userId, userId));

  const deliveries = async (userId: number) =>
    await schema.db
      .select({
        mode: core_notification_deliveries.mode,
        skipReason: core_notification_deliveries.skipReason,
        status: core_notification_deliveries.status,
      })
      .from(core_notification_deliveries)
      .where(eq(core_notification_deliveries.userId, userId))
      .orderBy(asc(core_notification_deliveries.id));

  const addressOf = (userId: number) => `user${userId}@example.com`;

  beforeAll(async () => {
    schema = await createPostgresTestSchema({
      prefix: "vitnode_content_follows",
      tables: {
        ftest_comments: followComments.table,
        ftest_draft_comments: draftComments.table,
        ftest_topics: followTopics.table,
      },
    });
    await schema.db
      .insert(core_languages)
      .values({ code: "en", name: "English" });
    const [role] = await schema.db
      .insert(core_roles)
      .values({ updatedAt: new Date() })
      .returning({ id: core_roles.id });
    await schema.db.insert(core_users).values(
      [...USERS, ...CROWD].map(id => ({
        avatarColor: "000000",
        email: addressOf(id),
        id,
        ipAddress: "127.0.0.1",
        name: `user${id}`,
        nameCode: `user${id}`,
        roleId: role.id,
      })),
    );
  }, 120_000);

  afterAll(async () => {
    await schema?.drop();
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    // Only `Date` is fake, and it runs with the real clock: the database
    // driver keeps its real timers. It starts, and `tick()` keeps it, ahead of
    // the database's `now()`, which stamps `publishedAt` - the fake clock
    // advances in steps, so it would otherwise trail by a few milliseconds.
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 1000);
    sent.length = 0;
    await schema.client.unsafe(
      `truncate ftest_comments, ftest_draft_comments, ftest_topics, core_queue,
        core_notification_events, core_notifications, core_notification_receipts,
        core_notification_deliveries, core_notification_user_state,
        core_content_follows, core_content_submissions restart identity cascade`,
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("the follow service", () => {
    // A frozen clock, so a follow's timestamps can be named exactly.
    beforeEach(() => {
      vi.useRealTimers();
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(Date.now());
    });

    const SAVED: FollowDelivery = { email: "weekly", inApp: false };
    const DEFAULTS: FollowDelivery = { email: "daily", inApp: true };
    const CHOSEN: FollowDelivery = { email: "immediate", inApp: true };

    type State = "active" | "missing" | "unfollowed";
    type Action = "auto" | "defaults" | "explicit" | "unfollow";

    const act = async (action: Action, topic: number) => {
      const key = keyOf(FOLLOWER, topic);
      if (action === "defaults") return await followContent(schema.db, key);
      if (action === "explicit") {
        return await followContent(schema.db, key, { delivery: CHOSEN });
      }
      if (action === "auto") {
        return await autoFollowContent(schema.db, key, { delivery: DEFAULTS });
      }

      return await unfollowContent(schema.db, key);
    };

    it.each<
      [
        State,
        Action,
        (times: { before: Date; now: Date; stopped: Date }) => unknown,
        returned?: boolean,
      ]
    >([
      [
        "missing",
        "defaults",
        ({ now }) => ({ ...DEFAULTS, followedAt: now, unfollowedAt: null }),
      ],
      [
        "missing",
        "explicit",
        ({ now }) => ({ ...CHOSEN, followedAt: now, unfollowedAt: null }),
      ],
      [
        "missing",
        "auto",
        ({ now }) => ({ ...DEFAULTS, followedAt: now, unfollowedAt: null }),
        true,
      ],
      ["missing", "unfollow", () => undefined, false],
      [
        "active",
        "defaults",
        ({ before }) => ({ ...SAVED, followedAt: before, unfollowedAt: null }),
      ],
      [
        "active",
        "explicit",
        ({ before }) => ({ ...CHOSEN, followedAt: before, unfollowedAt: null }),
      ],
      [
        "active",
        "auto",
        ({ before }) => ({ ...SAVED, followedAt: before, unfollowedAt: null }),
        false,
      ],
      [
        "active",
        "unfollow",
        ({ before, now }) => ({
          ...SAVED,
          followedAt: before,
          unfollowedAt: now,
        }),
        true,
      ],
      [
        "unfollowed",
        "defaults",
        ({ now }) => ({ ...DEFAULTS, followedAt: now, unfollowedAt: null }),
      ],
      [
        "unfollowed",
        "explicit",
        ({ now }) => ({ ...CHOSEN, followedAt: now, unfollowedAt: null }),
      ],
      [
        "unfollowed",
        "auto",
        ({ before, stopped }) => ({
          ...SAVED,
          followedAt: before,
          unfollowedAt: stopped,
        }),
        false,
      ],
      [
        "unfollowed",
        "unfollow",
        ({ before, stopped }) => ({
          ...SAVED,
          followedAt: before,
          unfollowedAt: stopped,
        }),
        false,
      ],
    ])("%s + %s", async (state, action, expected, returned) => {
      const topic = await createTopic();
      await setFollowDefaults(FOLLOWER, DEFAULTS);
      const before = new Date(Date.now() - 60_000);
      const stopped = new Date(Date.now() - 30_000);
      if (state !== "missing") {
        await schema.db.insert(core_content_follows).values({
          ...SAVED,
          contentTypeId: TOPIC,
          followedAt: before,
          itemId: String(topic),
          unfollowedAt: state === "unfollowed" ? stopped : null,
          userId: FOLLOWER,
        });
      }
      const now = new Date();

      const result = await act(action, topic);

      const row = await followRow(FOLLOWER, topic);
      expect(row).toEqual(expected({ before, now, stopped }));
      const visible =
        row && row.unfollowedAt === null
          ? {
              anonymous: false,
              delivery: { email: row.email, inApp: row.inApp },
              following: true,
            }
          : { anonymous: false, delivery: null, following: false };
      await expect(
        readContentFollow(schema.db, keyOf(FOLLOWER, topic)),
      ).resolves.toEqual(visible);
      expect(result).toEqual(returned ?? visible);
    });

    it.each([
      ["the explicit save first", "sequential-explicit"],
      ["the auto-follow first", "sequential-auto"],
      ["both at once", "concurrent"],
    ] as const)(
      "lets an explicit save beat an auto-follow, with %s",
      async (_, order) => {
        const topic = await createTopic();
        await setFollowDefaults(FOLLOWER, DEFAULTS);
        const key = keyOf(FOLLOWER, topic);
        const explicit = async () =>
          await followContent(schema.db, key, { delivery: CHOSEN });
        const auto = async () =>
          await schema.db.transaction(
            async tx =>
              await autoFollowContent(tx, key, { delivery: DEFAULTS }),
          );

        if (order === "concurrent") {
          await Promise.all([explicit(), auto()]);
        } else if (order === "sequential-explicit") {
          await explicit();
          await auto();
        } else {
          await auto();
          await explicit();
        }

        await expect(followRow(FOLLOWER, topic)).resolves.toMatchObject(CHOSEN);
      },
    );
  });

  describe("account defaults", () => {
    it("saves the defaults without touching the email mute or existing follows", async () => {
      const topic = await createTopic();
      await follow(FOLLOWER, topic, ON);
      await updateNotificationPreferences(await contextAs(FOLLOWER), FOLLOWER, {
        followEmailEnabled: false,
      });

      await setFollowDefaults(FOLLOWER, { email: "weekly", inApp: false });

      await expect(getFollowPreferences(schema.db, FOLLOWER)).resolves.toEqual({
        autoFollowOnReply: true,
        defaultDelivery: { email: "weekly", inApp: false },
        followEmailEnabled: false,
      });
      await expect(followRow(FOLLOWER, topic)).resolves.toMatchObject(ON);
    });
  });

  describe("the follow routes", () => {
    const app = new OpenAPIHono<EnvVitNode>();
    app.use("*", async (c, next) => {
      const user = c.req.header("x-user");
      provide(c, user ? Number(user) : null);
      await next();
    });
    for (const { handler, route } of buildContentPublicRoutes(followTopics, {
      pluginId: PLUGIN_ID,
    })) {
      app.openapi(route, handler);
    }
    app.onError((error, c) =>
      error instanceof HTTPException
        ? error.getResponse()
        : c.json({ error: String(error) }, 500),
    );

    const call = async (
      method: "DELETE" | "GET" | "PUT",
      id: number | string,
      body?: unknown,
    ) =>
      await app.request(`/${id}/follow`, {
        method,
        headers: {
          "Content-Type": "application/json",
          "x-user": String(FOLLOWER),
        },
        ...(method === "PUT" ? { body: JSON.stringify(body ?? {}) } : {}),
      });

    const AVAILABLE = {
      emailModes: ["none", "immediate", "daily", "weekly"],
      inApp: true,
    };

    it("reads, saves and repeats a follow, privately", async () => {
      const topic = await createTopic();
      await setFollowDefaults(FOLLOWER, { email: "daily", inApp: true });

      const read = await call("GET", topic);
      expect(read.status).toBe(200);
      expect(read.headers.get("Cache-Control")).toBe("private, no-store");
      await expect(read.json()).resolves.toEqual({
        anonymous: false,
        availableDelivery: AVAILABLE,
        delivery: null,
        followerCount: 0,
        following: false,
      });

      const saved = await call("PUT", topic, {});
      expect(saved.headers.get("Cache-Control")).toBe("private, no-store");
      await expect(saved.json()).resolves.toEqual({
        anonymous: false,
        availableDelivery: AVAILABLE,
        delivery: { email: "daily", inApp: true },
        followerCount: 1,
        following: true,
      });
      const started = (await followRow(FOLLOWER, topic))?.followedAt;

      tick();
      const repeated = await call("PUT", topic, {});
      await expect(repeated.json()).resolves.toMatchObject({
        delivery: { email: "daily", inApp: true },
      });
      tick();
      const changed = await call("PUT", topic, {
        delivery: { email: "none", inApp: false },
      });
      await expect(changed.json()).resolves.toMatchObject({
        delivery: { email: "none", inApp: false },
        following: true,
      });
      await expect(followRow(FOLLOWER, topic)).resolves.toMatchObject({
        followedAt: started,
      });
    });

    it.each<[string, (topic: number) => Promise<unknown>]>([
      ["missing", async () => {}],
      [
        "unpublished",
        async topic => await (await topicService()).unpublish(topic),
      ],
      [
        "hidden",
        async topic =>
          await (
            await topicService()
          ).hide(topic, { actorUserId: TOPIC_AUTHOR }),
      ],
    ])("answers 404 to GET and PUT for a %s topic", async (state, change) => {
      const topic = await createTopic();
      await change(topic);
      const id = state === "missing" ? topic + 100 : topic;

      expect((await call("GET", id)).status).toBe(404);
      expect((await call("PUT", id, {})).status).toBe(404);
      await expect(followRow(FOLLOWER, id)).resolves.toBeUndefined();
    });

    it.each<[string, () => Promise<Response>]>([
      ["GET with a malformed id", async () => await call("GET", "abc")],
      ["PUT with a malformed id", async () => await call("PUT", "abc", {})],
      ["DELETE with a malformed id", async () => await call("DELETE", "abc")],
      [
        "PUT with a malformed delivery",
        async () =>
          await call("PUT", await createTopic(), {
            delivery: { email: "hourly", inApp: true },
          }),
      ],
    ])("answers 400 to %s", async (_, request) => {
      expect((await request()).status).toBe(400);
    });

    it("unfollows idempotently with 204", async () => {
      const topic = await createTopic();
      await follow(FOLLOWER, topic, ON);
      tick();

      const first = await call("DELETE", topic);
      expect(first.status).toBe(204);
      expect(first.headers.get("Cache-Control")).toBe("private, no-store");
      const stopped = (await followRow(FOLLOWER, topic))?.unfollowedAt;
      expect(stopped).toBeInstanceOf(Date);

      tick();
      expect((await call("DELETE", topic)).status).toBe(204);
      expect((await call("DELETE", topic + 100)).status).toBe(204);
      await expect(followRow(FOLLOWER, topic)).resolves.toMatchObject({
        unfollowedAt: stopped,
      });
    });

    it.each<[string, (topic: number) => Promise<unknown>]>([
      [
        "unpublished",
        async topic => await (await topicService()).unpublish(topic),
      ],
      [
        "hidden",
        async topic =>
          await (
            await topicService()
          ).hide(topic, { actorUserId: TOPIC_AUTHOR }),
      ],
    ])("still unfollows a topic that was %s since", async (_, change) => {
      const topic = await createTopic();
      await follow(FOLLOWER, topic, ON);
      await change(topic);
      tick();

      expect((await call("DELETE", topic)).status).toBe(204);
      await expect(
        readContentFollow(schema.db, keyOf(FOLLOWER, topic)),
      ).resolves.toEqual({
        anonymous: false,
        delivery: null,
        following: false,
      });
    });

    const listFollowers = async (topic: number, cursor?: string) => {
      const response = await app.request(
        `/${topic}/followers${cursor ? `?cursor=${cursor}` : ""}`,
        { headers: { "x-user": String(FOLLOWER) } },
      );
      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");

      return (await response.json()) as {
        anonymousCount: number;
        edges: { anonymous: boolean; user: { id: number }; viewer: boolean }[];
        nextCursor: null | string;
      };
    };

    it("lists anonymous followers only to themselves and counts the rest", async () => {
      const topic = await createTopic();
      await followContent(schema.db, keyOf(OTHER_FOLLOWER, topic), {
        anonymous: true,
      });
      tick();
      await followContent(schema.db, keyOf(COMMENTER, topic));
      tick();
      const saved = await call("PUT", topic, { anonymous: true });
      await expect(saved.json()).resolves.toMatchObject({
        anonymous: true,
        followerCount: 3,
      });

      const page = await listFollowers(topic);

      expect(page).toEqual({
        anonymousCount: 1,
        edges: [
          expect.objectContaining({
            anonymous: true,
            user: expect.objectContaining({ id: FOLLOWER }),
            viewer: true,
          }),
          expect.objectContaining({
            anonymous: false,
            user: expect.objectContaining({ id: COMMENTER }),
            viewer: false,
          }),
        ],
        nextCursor: null,
      });
    });

    it("starts follows anonymous for a member who browses anonymously", async () => {
      const topic = await createTopic();
      const other = await createTopic();
      await schema.db
        .update(core_users)
        .set({ hideOnlineStatus: true })
        .where(eq(core_users.id, FOLLOWER));
      try {
        await expect((await call("GET", topic)).json()).resolves.toMatchObject({
          anonymous: true,
          following: false,
        });
        await expect(
          (await call("PUT", topic, {})).json(),
        ).resolves.toMatchObject({ anonymous: true, following: true });
        // A delivery-only change keeps the follow's own setting.
        await call("PUT", topic, { anonymous: false });
        await expect(
          (
            await call("PUT", topic, {
              delivery: { email: "none", inApp: false },
            })
          ).json(),
        ).resolves.toMatchObject({ anonymous: false });
        // An explicit choice wins over the default.
        await expect(
          (await call("PUT", other, { anonymous: false })).json(),
        ).resolves.toMatchObject({ anonymous: false, following: true });
      } finally {
        await schema.db
          .update(core_users)
          .set({ hideOnlineStatus: false })
          .where(eq(core_users.id, FOLLOWER));
      }
    });

    it("pages followers newest first without repeats", async () => {
      const topic = await createTopic();
      const crowd = CROWD.slice(0, CONTENT_FOLLOWERS_LIST_PAGE_SIZE + 5);
      for (const userId of crowd) {
        await followContent(schema.db, keyOf(userId, topic));
        tick();
      }

      const first = await listFollowers(topic);
      expect(first.edges).toHaveLength(CONTENT_FOLLOWERS_LIST_PAGE_SIZE);
      expect(first.nextCursor).not.toBeNull();
      const second = await listFollowers(topic, first.nextCursor ?? "");

      expect(second.nextCursor).toBeNull();
      const ids = [...first.edges, ...second.edges].map(edge => edge.user.id);
      expect(ids).toStrictEqual(crowd.toReversed());
    });

    it("answers 401 to a guest and 404 for a missing topic", async () => {
      const topic = await createTopic();

      expect((await app.request(`/${topic}/followers`, {})).status).toBe(401);
      expect(
        (
          await app.request(`/${topic + 100}/followers`, {
            headers: { "x-user": String(FOLLOWER) },
          })
        ).status,
      ).toBe(404);
    });
  });

  describe("clean-up", () => {
    it("removes a deleted member's follows", async () => {
      const LEAVING = 6;
      await schema.db.insert(core_users).values({
        avatarColor: "000000",
        email: addressOf(LEAVING),
        id: LEAVING,
        ipAddress: "127.0.0.1",
        name: "leaving",
        nameCode: "leaving",
        roleId: (await schema.db.select().from(core_roles))[0].id,
      });
      const topic = await createTopic();
      await follow(LEAVING, topic, ON);
      await follow(FOLLOWER, topic, ON);

      await schema.db.delete(core_users).where(eq(core_users.id, LEAVING));

      await expect(followRow(LEAVING, topic)).resolves.toBeUndefined();
      await expect(followRow(FOLLOWER, topic)).resolves.toBeDefined();
    });

    it("removes a deleted topic's follows and no other", async () => {
      const [doomed, kept] = [await createTopic(), await createTopic()];
      await follow(FOLLOWER, doomed, ON);
      await follow(FOLLOWER, kept, ON);
      // An opt-out goes too.
      await follow(OTHER_FOLLOWER, doomed, ON);
      await unfollowContent(schema.db, keyOf(OTHER_FOLLOWER, doomed));

      await (await topicService()).delete(doomed);

      await expect(
        schema.db
          .select({ itemId: core_content_follows.itemId })
          .from(core_content_follows),
      ).resolves.toEqual([{ itemId: String(kept) }]);
    });
  });

  describe("auto-follow on reply", () => {
    const DEFAULTS: FollowDelivery = { email: "weekly", inApp: true };

    it("follows the topic of a top-level and of a nested reply", async () => {
      const [first, second] = [await createTopic(), await createTopic()];
      const parent = await createComment({ author: COMMENTER, topic: second });
      await setFollowDefaults(REPLIER, DEFAULTS);

      await reply(REPLIER, { topic: first });
      await reply(REPLIER, { parent, topic: second });

      await expect(
        schema.db
          .select({
            contentTypeId: core_content_follows.contentTypeId,
            email: core_content_follows.email,
            inApp: core_content_follows.inApp,
            itemId: core_content_follows.itemId,
          })
          .from(core_content_follows)
          .where(eq(core_content_follows.userId, REPLIER))
          .orderBy(asc(core_content_follows.itemId)),
      ).resolves.toEqual([
        { ...DEFAULTS, contentTypeId: TOPIC, itemId: String(first) },
        { ...DEFAULTS, contentTypeId: TOPIC, itemId: String(second) },
      ]);
    });

    it.each<[string, (topic: number) => Promise<void>, unknown]>([
      [
        "with auto-follow off",
        async () => {
          await setFollowDefaults(REPLIER, DEFAULTS, false);
        },
        undefined,
      ],
      [
        "who already follows silently",
        async topic => {
          await setFollowDefaults(REPLIER, DEFAULTS);
          await follow(REPLIER, topic, { email: "none", inApp: false });
        },
        expect.objectContaining({ email: "none", inApp: false }),
      ],
      [
        "who unfollowed",
        async topic => {
          await setFollowDefaults(REPLIER, DEFAULTS);
          await follow(REPLIER, topic);
          await unfollowContent(schema.db, keyOf(REPLIER, topic));
        },
        expect.objectContaining({ unfollowedAt: expect.any(Date) }),
      ],
    ])("leaves the follow of a member %s as it was", async (_, setup, row) => {
      const topic = await createTopic();
      await setup(topic);

      await reply(REPLIER, { topic });

      await expect(followRow(REPLIER, topic)).resolves.toEqual(row);
    });

    it("does not follow for a reply saved as a draft", async () => {
      const topic = await createTopic();
      await setFollowDefaults(REPLIER, DEFAULTS);

      await reply(REPLIER, { topic }, draftComments);

      await expect(followRow(REPLIER, topic)).resolves.toBeUndefined();
    });

    it("rolls the follow back with the reply", async () => {
      const topic = await createTopic();
      await setFollowDefaults(REPLIER, DEFAULTS);
      const transaction = schema.db.transaction.bind(schema.db);
      type Tx = Parameters<Parameters<typeof schema.db.transaction>[0]>[0];
      vi.spyOn(schema.db, "transaction").mockImplementationOnce(
        async (run, config) =>
          await transaction(async (tx: Tx) => {
            await run(tx);
            throw new Error("rolled back");
          }, config),
      );

      await expect(reply(REPLIER, { topic })).rejects.toThrow("rolled back");

      await expect(followRow(REPLIER, topic)).resolves.toBeUndefined();
      await expect(
        schema.db.select().from(followComments.table),
      ).resolves.toEqual([]);
    });
  });

  describe("first publication", () => {
    const followedEvents = async () =>
      (await events()).filter(event => event.relation === "followed");

    it("tells followers about a new comment, worded for followers", async () => {
      const topic = await createTopic();
      await follow(FOLLOWER, topic, ON);
      await follow(OTHER_FOLLOWER, topic, ON);
      tick();

      await createComment({ author: COMMENTER, topic });
      await drain();

      expect(
        (await events()).map(event => [event.relation, event.recipientIds]),
      ).toEqual([
        ["comment", [TOPIC_AUTHOR]],
        ["followed", [FOLLOWER, OTHER_FOLLOWER]],
      ]);
      await expect(items(FOLLOWER)).resolves.toHaveLength(1);
      await expect(items(OTHER_FOLLOWER)).resolves.toHaveLength(1);
    });

    it("never tells a follower about their own comment, and still records the page", async () => {
      const topic = await createTopic();
      await follow(COMMENTER, topic, ON);
      tick();

      await createComment({ author: COMMENTER, topic });
      await drain();

      await expect(followedEvents()).resolves.toEqual([
        expect.objectContaining({
          idempotencyKey: expect.stringMatching(/:followed:0$/),
          recipientIds: [],
        }),
      ]);
      await expect(items(COMMENTER)).resolves.toEqual([]);
    });

    it.each<[string, (topic: number) => Promise<unknown>]>([
      [
        "follows only after the comment was published",
        async topic => await follow(FOLLOWER, topic, ON),
      ],
      [
        "unfollows before the job runs",
        async topic => await unfollowContent(schema.db, keyOf(FOLLOWER, topic)),
      ],
      [
        "unfollows and follows again before the job runs",
        async topic => {
          await unfollowContent(schema.db, keyOf(FOLLOWER, topic));
          tick();
          await follow(FOLLOWER, topic, ON);
        },
      ],
    ])("tells nothing to a member who %s", async (name, change) => {
      const topic = await createTopic();
      if (!name.startsWith("follows only")) await follow(FOLLOWER, topic, ON);
      tick();
      await createComment({ author: COMMENTER, topic });
      tick();

      await change(topic);
      await drain();

      await expect(followedEvents()).resolves.toEqual([
        expect.objectContaining({ recipientIds: [] }),
      ]);
      await expect(items(FOLLOWER)).resolves.toEqual([]);
      await expect(receipts(FOLLOWER)).resolves.toEqual([]);
    });

    it("gives a parent author who also follows one notification with both channels", async () => {
      const topic = await createTopic();
      const parent = await createComment({ author: COMMENTER, topic });
      await drain();
      await updateNotificationPreferences(
        await contextAs(COMMENTER),
        COMMENTER,
        { types: { [REPLY_TYPE]: { email: "none", inApp: false } } },
      );
      await follow(COMMENTER, topic, { email: "immediate", inApp: true });
      tick();

      await createComment({ author: REPLIER, parent, topic });
      await drain();

      const replyEvents = (await events()).filter(
        event =>
          (event.data as { parentId: null | string }).parentId ===
          String(parent),
      );
      expect(
        replyEvents.map(event => [event.relation, event.recipientIds]),
      ).toEqual([
        ["reply", [COMMENTER]],
        ["comment", [TOPIC_AUTHOR]],
        ["followed", []],
      ]);
      await expect(receipts(COMMENTER)).resolves.toEqual([
        { emailDeliveryId: expect.any(Number), emailPending: true },
      ]);
      await expect(items(COMMENTER)).resolves.toHaveLength(1);
      await expect(deliveries(COMMENTER)).resolves.toMatchObject([
        { mode: "immediate", status: "pending" },
      ]);
    });

    it("walks a large audience page by page, and a retried page stores nothing twice", async () => {
      const topic = await createTopic();
      await schema.db.insert(core_content_follows).values(
        CROWD.map(userId => ({
          ...ON,
          contentTypeId: TOPIC,
          followedAt: new Date(),
          itemId: String(topic),
          userId,
        })),
      );
      tick();
      await createComment({ author: COMMENTER, topic });
      const [publication] = await intents();
      const c = await contextAs(null);

      await processContentNotificationIntent(c, publication);
      const [first] = await followerPages();
      expect(first).toMatchObject({ cursor: 0 });

      await processContentNotificationIntent(c, first);
      await processContentNotificationIntent(c, first);
      const pages = await followerPages();
      expect(pages.map(page => "cursor" in page && page.cursor)).toEqual([
        0,
        CROWD[CONTENT_FOLLOWER_PAGE_SIZE - 1],
      ]);

      await processContentNotificationIntent(c, pages[1]);
      await processContentNotificationIntent(c, pages[1]);

      expect((await followerPages()).length).toBe(2);
      expect(
        (await followedEvents()).map(event => event.recipientIds.length),
      ).toEqual([CONTENT_FOLLOWER_PAGE_SIZE, 1]);
    });

    it("reaches only direct recipients for an intent stored before follows existed", async () => {
      const topic = await createTopic();
      await follow(FOLLOWER, topic, ON);
      await follow(TOPIC_AUTHOR, topic, { email: "immediate", inApp: true });
      tick();
      await createComment({ author: COMMENTER, topic });
      const [{ publishedAt: _, ...legacy }] = (await intents()) as Extract<
        ContentNotificationIntent,
        { trigger: "firstPublication" }
      >[];
      await schema.db.delete(core_queue);

      await processContentNotificationIntent(await contextAs(null), legacy);
      await drain();

      expect(
        (await events()).map(event => [
          event.relation,
          event.recipientIds,
          "followSince" in (event.data as object),
        ]),
      ).toEqual([["comment", [TOPIC_AUTHOR], false]]);
      await expect(followerPages()).resolves.toEqual([]);
      await expect(items(FOLLOWER)).resolves.toEqual([]);
      // Without a follow context the author's follow adds no email.
      await expect(deliveries(TOPIC_AUTHOR)).resolves.toEqual([]);
    });
  });

  describe("follower email", () => {
    const WEEK_LATER = 8 * 86_400_000;

    it.each(["immediate", "daily", "weekly"] as const)(
      "sends a follower's %s email",
      async mode => {
        const topic = await createTopic();
        await follow(FOLLOWER, topic, { email: mode, inApp: false });
        tick();
        await createComment({ author: COMMENTER, topic });
        await drain();

        await expect(items(FOLLOWER)).resolves.toEqual([]);
        await expect(deliveries(FOLLOWER)).resolves.toEqual(
          mode === "immediate"
            ? [expect.objectContaining({ mode, status: "pending" })]
            : [],
        );

        const later = new Date(Date.now() + WEEK_LATER);
        await planNotificationDigests(await contextAs(null), { now: later });
        await sendEmails(later);

        await expect(deliveries(FOLLOWER)).resolves.toEqual([
          expect.objectContaining({ mode, status: "sent" }),
        ]);
        expect(sent).toEqual([addressOf(FOLLOWER)]);
      },
    );

    it.each<
      [
        string,
        (topic: number) => Promise<unknown>,
        { emailDeliveryId: unknown; emailPending: boolean },
      ]
    >([
      [
        "unfollows",
        async topic => await unfollowContent(schema.db, keyOf(FOLLOWER, topic)),
        { emailDeliveryId: expect.any(Number), emailPending: false },
      ],
      [
        "mutes follow email",
        async () =>
          await updateNotificationPreferences(
            await contextAs(FOLLOWER),
            FOLLOWER,
            { followEmailEnabled: false },
          ),
        { emailDeliveryId: expect.any(Number), emailPending: false },
      ],
      [
        "switches the follow to Silent",
        async topic =>
          await follow(FOLLOWER, topic, { email: "none", inApp: false }),
        { emailDeliveryId: expect.any(Number), emailPending: false },
      ],
      [
        "switches the follow to a daily digest",
        async topic =>
          await follow(FOLLOWER, topic, { email: "daily", inApp: false }),
        { emailDeliveryId: null, emailPending: true },
      ],
    ])(
      "holds back queued follower email when the follower %s, and still sends direct email",
      async (_, change, receipt) => {
        await updateNotificationPreferences(
          await contextAs(TOPIC_AUTHOR),
          TOPIC_AUTHOR,
          { types: { [REPLY_TYPE]: { email: "immediate" } } },
        );
        const topic = await createTopic();
        await follow(FOLLOWER, topic, { email: "immediate", inApp: false });
        tick();
        await createComment({ author: COMMENTER, topic });
        await drain();
        await expect(deliveries(FOLLOWER)).resolves.toHaveLength(1);

        await change(topic);
        await sendEmails();

        expect(sent).toEqual([addressOf(TOPIC_AUTHOR)]);
        await expect(deliveries(FOLLOWER)).resolves.toEqual([
          expect.objectContaining({ skipReason: "empty", status: "skipped" }),
        ]);
        await expect(receipts(FOLLOWER)).resolves.toEqual([receipt]);
      },
    );

    it("keeps a topic author's direct email after they unfollow", async () => {
      await updateNotificationPreferences(
        await contextAs(TOPIC_AUTHOR),
        TOPIC_AUTHOR,
        { types: { [REPLY_TYPE]: { email: "immediate" } } },
      );
      const topic = await createTopic();
      await follow(TOPIC_AUTHOR, topic, { email: "immediate", inApp: true });
      tick();
      await createComment({ author: COMMENTER, topic });
      await drain();

      await unfollowContent(schema.db, keyOf(TOPIC_AUTHOR, topic));
      await sendEmails();

      expect(sent).toEqual([addressOf(TOPIC_AUTHOR)]);
    });
  });
});
