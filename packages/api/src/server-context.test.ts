import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { getCookie } from "hono/cookie";
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ServerContext, ServerContextOptions } from "@/server-context";

import { getDefaultBlockRegistry } from "@/blocks/registry";
import { scopedDatabase } from "@/cloudflare/database";
import { VitNodeAPI } from "@/config";
import { defineContentType } from "@/content/define";
import { field } from "@/content/fields";
import { createContentModel } from "@/content/server/model";
import { buildContentAdminModule } from "@/content/server/module";
import { ensureContentPreviewSecret } from "@/content/server/preview-secret";
import { core_admin_permissions } from "@/database/admins";
import { core_logs } from "@/database/logs";
import { core_queue } from "@/database/queue";
import { core_sessions } from "@/database/sessions";
import { type CacheClient, cacheStore } from "@/lib/cache";
import {
  closeCacheClient,
  createCacheClient,
  waitForCacheClient,
} from "@/lib/cache-client";
import { checkStaffPermission, isStaff } from "@/lib/check-staff-permission";
import { closeDatabase } from "@/lib/close-database";
import { buildModule } from "@/lib/module";
import { buildApiPlugin } from "@/lib/plugin";
import { ensureServerSecret } from "@/lib/server-secret";
import { SessionModel } from "@/models/session";
import { sendEmailQueueTask } from "@/modules/queue/tasks/send-email.task";
import {
  invalidatePageCacheTags,
  pageCacheRuntime,
} from "@/page-cache/store.server";
import { ServerContextRequestError, withServerContext } from "@/server-context";
import { testManifest } from "@/tests/manifest";
import { createMemoryDb } from "@/tests/memory-db";
import { startRedisServer } from "@/tests/redis-server";
import { buildApiConfig } from "@/vitnode.config";
import { isWebSocketEnabled } from "@/ws/registry";
import { currentRealtimeScope } from "@/ws/runtime";

const labels = createContentModel(
  defineContentType({
    fields: { title: field.text({ required: true, maxLength: 100 }) },
    id: "test.script-label",
    tableName: "test_script_labels",
  }),
);

/** Two plugins with this content type collide, after the connections opened. */
const labelsPlugin = (pluginId = "@vitnode/example") =>
  buildApiPlugin({
    manifest: testManifest(pluginId),
    modules: [
      buildModule({
        modules: [
          buildContentAdminModule({ contentTypes: [labels], pluginId }),
        ],
        name: "admin",
        pluginId,
        routes: [],
      }),
    ],
  });

/** An in-memory database whose driver says when it is closed. */
const createDatabase = (end = async () => await Promise.resolve()) => {
  const memory = createMemoryDb();
  const close = vi.fn(end);

  return {
    close,
    db: Object.assign(memory.db, { $client: { end: close } }),
    rows: memory.rows,
  };
};

type Options = Partial<Parameters<typeof buildApiConfig>[0]>;

const configOf = (db: object, options: Options = {}) =>
  buildApiConfig({
    dbProvider: db as never,
    metadata: { title: "Script" },
    plugins: [labelsPlugin()],
    ...options,
  });

const run = async <T>(
  work: (c: ServerContext) => Promise<T> | T,
  { config, ...options }: ServerContextOptions & { config?: Options } = {},
) => {
  const database = createDatabase();

  return {
    ...database,
    result: await withServerContext(
      configOf(database.db, config),
      work,
      options,
    ),
  };
};

const thrownBy = async (action: () => unknown): Promise<unknown> => {
  try {
    await action();
  } catch (error) {
    return error;
  }

  return undefined;
};

const logged = vi.spyOn(console, "error");

beforeEach(() => {
  vi.stubEnv("REDIS_URL", "");
  logged.mockReset().mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("what a script gets", () => {
  it("is every registered service, and nobody signed in", async () => {
    await run(async c => {
      const [registered] = c.get("core").contentModels;
      expect(registered.model).toBe(labels);
      await c.get("db").transaction(async tx => {
        await labels.service(c).create({ title: "From a script" }, { tx });
      });
      expect(await labels.service(c).findById(1)).toMatchObject({
        title: "From a script",
      });

      expect(c.get("user")).toBeNull();
      expect(c.get("admin")).toBeNull();
      expect(c.get("i18n").resolveLocale()).toBe("en");
    });
  });

  it("carries no permission and creates no session", async () => {
    const { rows } = await run(async c => {
      expect(
        await checkStaffPermission(c, {
          module: "users",
          permission: "can_view",
          plugin: "@vitnode/core",
          type: "admin",
        }),
      ).toBe(false);
      for (const type of ["admin", "moderator"] as const) {
        expect(await isStaff(c, { type, userId: 1 })).toBe(false);
      }
    });

    expect(rows(core_sessions)).toEqual([]);
    expect(rows(core_admin_permissions)).toEqual([]);
  });

  it.each<[string, (c: ServerContext) => unknown]>([
    ["c.req", c => c.req],
    ["c.res", c => c.res],
    ["c.header", c => c.header],
    ["c.json", c => c.json],
    ["a cookie", c => getCookie(c as Context, "session")],
    ["a session", async c => await new SessionModel(c).getUser()],
  ])("refuses %s", async (_label, use) => {
    await run(async c => {
      expect(await thrownBy(() => use(c))).toBeInstanceOf(
        ServerContextRequestError,
      );
    });
  });

  it("logs as a script", async () => {
    vi.spyOn(console, "warn").mockImplementationOnce(() => undefined);
    const { rows } = await run(async c => {
      await c.get("log").warn("Skipped a post");
    });

    expect(rows(core_logs)).toMatchObject([
      { method: "SCRIPT", path: "script", statusCode: 0, userId: null },
    ]);
  });
});

describe("what a script leaves alone", () => {
  it("is the cron schedule, the queue and the WebSocket", async () => {
    const schedule = vi.fn();
    const sendEmail = vi.fn(async () => await Promise.resolve());

    const { rows } = await run(
      async c => {
        const { id } = await c.get("queue").dispatch(sendEmailQueueTask, {
          html: "<p>Hello</p>",
          subject: "Hello",
          text: "Hello",
          to: "member@example.com",
        });
        // What a request does to run the task right after its response.
        c.get("notifications").processAfterResponse(id ?? 0);
        c.get("notifications").flushAfterResponse();
        expect(isWebSocketEnabled()).toBe(false);
      },
      { config: { cron: { schedule }, email: { adapter: { sendEmail } } } },
    );

    expect(rows(core_queue)).toMatchObject([{ status: "pending" }]);
    expect(schedule).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("is everything process-wide, once it ends", async () => {
    vi.useFakeTimers();

    await run(() => {
      expect(getDefaultBlockRegistry()).toBeDefined();
      expect(currentRealtimeScope()).toBeDefined();
    });

    expect(getDefaultBlockRegistry()).toBeUndefined();
    expect(currentRealtimeScope()).toBeUndefined();
    expect(pageCacheRuntime()).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("what a script closes", () => {
  let redis: Awaited<ReturnType<typeof startRedisServer>>;

  beforeEach(async () => {
    redis = await startRedisServer();
  });

  afterEach(async () => {
    await redis.stop();
  });

  const colliding = () => [labelsPlugin(), labelsPlugin("@vitnode/copy")];

  it.each<[string, () => unknown, string, (() => Options["plugins"])?]>([
    ["after the work", () => "done", "undefined"],
    [
      "after the work failed",
      () => {
        throw new TypeError("the import failed");
      },
      "TypeError: the import failed",
    ],
    ["when it can't start", () => "never runs", "test.script-label", colliding],
  ])(
    "is what it opened, last first, %s",
    async (_label, work, thrown, plugins) => {
      const closed: string[] = [];
      const { close, db } = createDatabase(async () => {
        await redis.disconnected();
        closed.push(`database, with ${redis.open()} Redis connections`);
      });
      const callback = vi.fn(async (c: ServerContext) => {
        await cacheStore(c as Context).setSystem("key", 1, 5);

        return work();
      });

      const error = await thrownBy(
        async () =>
          await withServerContext(
            configOf(db, {
              redis: { url: redis.url },
              ...(plugins ? { plugins: plugins() } : {}),
            }),
            callback,
            { closeDatabase: true },
          ),
      );

      expect(redis.connections()).toBe(1);
      expect(close).toHaveBeenCalledOnce();
      expect(closed).toEqual(["database, with 0 Redis connections"]);
      expect(callback).toHaveBeenCalledTimes(plugins ? 0 : 1);
      expect(String(error)).toContain(thrown);
    },
  );

  it("is opened again by the next call, with the same config", async () => {
    const { close, db } = createDatabase();
    const config = configOf(db, { redis: { url: redis.url } });

    for (const calls of [1, 2]) {
      await withServerContext(config, () => undefined);
      await redis.disconnected();
      expect([redis.connections(), redis.open()]).toEqual([calls, 0]);
    }

    // The config's own database stays open unless the caller says otherwise.
    expect(close).not.toHaveBeenCalled();
  });

  it("includes the page cache it opened for itself only", async () => {
    vi.stubEnv("REDIS_URL", redis.url);

    await run(
      async () => {
        expect(pageCacheRuntime()).toBeDefined();
        await expect(
          invalidatePageCacheTags(["topic:1"], { mode: "hard" }),
        ).resolves.toMatchObject({ status: "done" });
      },
      { config: { pageCache: { storage: "redis" } } },
    );
    await redis.disconnected();

    expect(redis.connections()).toBe(1);
    expect(pageCacheRuntime()).toBeUndefined();
  });

  it("is nothing when Redis is turned off or not configured", async () => {
    await run(
      async c => {
        // The cache then lives in the context's own memory.
        const store = cacheStore(c as Context);
        await store.setSystem("key", "value", 5);
        expect(await store.getSystem("key")).toBe("value");
      },
      { cacheClient: null, config: { redis: { url: redis.url } } },
    );
    await run(() => undefined);

    expect(redis.connections()).toBe(0);
  });

  it("is never a client somebody handed in", async () => {
    const client = createCacheClient({ url: redis.url });
    if (!client) throw new Error("No client.");
    await waitForCacheClient(client);

    await run(() => undefined, {
      cacheClient: client,
      config: { redis: { url: "redis://127.0.0.1:1" } },
    });

    expect(client.isReady).toBe(true);
    await closeCacheClient(client);
  });
});

describe("closing", () => {
  it("never hides the error or the result of the work", async () => {
    const { db } = createDatabase(async () => {
      await Promise.reject(new Error("the driver is gone"));
    });
    const options = { closeDatabase: true };

    await expect(
      withServerContext(
        configOf(db),
        () => {
          throw new Error("the import failed");
        },
        options,
      ),
    ).rejects.toThrow("the import failed");
    await expect(
      withServerContext(configOf(db), () => 42, options),
    ).resolves.toBe(42);
    expect(logged).toHaveBeenCalledTimes(2);
  });

  it("waits for work left for after the response, which can't fail the script", async () => {
    const order: string[] = [];
    const { db } = createDatabase(async () => {
      order.push("closed");
      await Promise.resolve();
    });
    const task = Promise.withResolvers<undefined>();

    const result = withServerContext(
      configOf(db),
      c => {
        c.executionCtx.waitUntil(
          task.promise.then(() => order.push("background")),
        );
        c.executionCtx.waitUntil(Promise.reject(new Error("no email today")));

        return "done";
      },
      { closeDatabase: true },
    );
    setImmediate(() => {
      task.resolve(undefined);
    });

    await expect(result).resolves.toBe("done");
    expect(order).toEqual(["background", "closed"]);
    expect(logged).toHaveBeenCalledOnce();
  });

  it("is safe for a database that has nothing to close, and twice", async () => {
    const { close, db } = createDatabase();

    await closeDatabase(createMemoryDb().db);
    await closeDatabase(db);
    await closeDatabase(db);

    expect(close).toHaveBeenCalledWith({ timeout: 5 });
  });
});

describe("contexts at the same time", () => {
  it("share neither registries nor a scoped database", async () => {
    const clients: { close: ReturnType<typeof vi.fn>; id: number }[] = [];
    const database = scopedDatabase(() => {
      const { close, db } = createDatabase();
      const id = clients.length;
      clients.push({ close, id });

      return Object.assign(db, { id });
    });
    const idOf = (c: ServerContext) =>
      (c.get("db") as unknown as { id: number }).id;
    const second = Promise.withResolvers<undefined>();

    const [first, other] = await Promise.all([
      withServerContext(configOf(database, { plugins: [] }), async c => {
        const before = idOf(c);
        await second.promise;

        return {
          ids: [before, idOf(c)],
          models: c.get("core").contentModels.length,
          registry: getDefaultBlockRegistry(),
        };
      }),
      withServerContext(configOf(database), c => {
        const id = idOf(c);
        second.resolve(undefined);

        return {
          ids: [id],
          models: c.get("core").contentModels.length,
          registry: getDefaultBlockRegistry(),
        };
      }),
    ]);

    expect(new Set(first.ids).size).toBe(1);
    expect(first.ids[0]).not.toBe(other.ids[0]);
    expect([first.models, other.models]).toEqual([0, 1]);
    expect(first.registry).toBeDefined();
    expect(first.registry).not.toBe(other.registry);
    expect(clients).toHaveLength(2);
    for (const { close } of clients) expect(close).toHaveBeenCalledOnce();
  });

  it("keep the secrets of two installations apart", async () => {
    const [one, two] = [createDatabase().db, createDatabase().db] as never[];

    for (const read of [
      ensureContentPreviewSecret,
      async (db: never) => await ensureServerSecret(db, "test"),
    ]) {
      const secret = await read(one);
      expect(await read(one)).toBe(secret);
      expect(await read(two)).not.toBe(secret);
    }
  });

  it("leave an HTTP request its own context", async () => {
    const api = createDatabase();
    const schedule = vi.fn();
    const app = new OpenAPIHono().basePath("/api");
    VitNodeAPI({
      app,
      vitNodeApiConfig: configOf(api.db, { cron: { schedule } }),
    });
    app.get("/probe", c =>
      c.json({
        isApiDatabase: (c.get("db") as unknown) === api.db,
        path: c.req.path,
        user: c.get("user"),
      }),
    );

    await run(async c => {
      const response = await app.request("/api/probe");

      expect(await response.json()).toEqual({
        isApiDatabase: true,
        path: "/api/probe",
        user: null,
      });
      expect(c.get("db")).not.toBe(api.db);
      expect(await thrownBy(() => c.req)).toBeInstanceOf(
        ServerContextRequestError,
      );
    });
    // The API does start what a script must not.
    expect(schedule).toHaveBeenCalledOnce();
  });
});

describe("waiting for Redis", () => {
  const createClient = (
    state: { isOpen?: boolean; isReady?: boolean } = {},
  ) => {
    const client = Object.assign(new EventEmitter(), {
      close: vi.fn(async () => await Promise.resolve()),
      destroy: vi.fn(),
      isOpen: true,
      isReady: false,
      ...state,
    });

    return { client, redis: client as unknown as CacheClient };
  };

  it.each([
    ["gives up in time", false],
    ["goes on once it answers", true],
  ])("%s, and leaves no timer or listener", async (_label, answers) => {
    vi.useFakeTimers();
    const { client, redis } = createClient();

    const ready = waitForCacheClient(redis, 5000);
    if (answers) client.emit("ready");
    else await vi.advanceTimersByTimeAsync(5000);

    await expect(ready).resolves.toBe(answers);
    expect(client.listenerCount("ready")).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ["closes a connected client", { isReady: true }, [1, 0]],
    ["drops one that never connected", { isReady: false }, [0, 1]],
    ["leaves a closed one", { isOpen: false }, [0, 0]],
  ])("%s", async (_label, state, calls) => {
    const { client, redis } = createClient(state);

    await closeCacheClient(redis);

    expect([
      client.close.mock.calls.length,
      client.destroy.mock.calls.length,
    ]).toEqual(calls);
  });
});
