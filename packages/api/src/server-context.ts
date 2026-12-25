import { Context } from "hono";
import { AsyncLocalStorage } from "node:async_hooks";

import type { BlockRegistry } from "@/blocks/types";
import type { VitNodeApiConfig } from "@/vitnode.config";

import { setBlockRegistryScope } from "@/blocks/registry";
import { isScopedDatabase } from "@/cloudflare/database";
import { prepareApiPlugins } from "@/lib/api-plugins";
import {
  closeCacheClient,
  createCacheClient,
  waitForCacheClient,
} from "@/lib/cache-client";
import { closeDatabase } from "@/lib/close-database";
import { loggerMiddleware } from "@/lib/logger-middleware";
import { NO_REQUEST } from "@/lib/request-scope";
import { createServerServices } from "@/lib/server-services";
import {
  createRedisPageCacheStore,
  scopePageCacheStore,
} from "@/page-cache/store.server";
import { currentRealtimeRuntime } from "@/ws/registry";
import {
  isWorkerdRuntime,
  runInRealtimeScope,
  type ScopedResource,
} from "@/ws/runtime";

import type { CacheClient, CacheConfig } from "./lib/cache";
import type { EnvVitNode } from "./middlewares/global.middleware";

/** Thrown when code inside {@link withServerContext} reaches for an HTTP request or response. */
export class ServerContextRequestError extends Error {
  override name = "ServerContextRequestError";

  constructor(member: string) {
    super(
      `[VitNode] c.${member} was used in withServerContext(), which has no HTTP request or response. Sessions, cookies, headers and route helpers only work in a route; pass the value in instead.`,
    );
  }
}

const refuse = (member: string): never => {
  throw new ServerContextRequestError(member);
};

/**
 * The context {@link withServerContext} passes to its callback. A Hono
 * `Context`, so content models and services take it like a route's, with the
 * same `c.get(...)` values. It acts as the system: `user`, `admin` and
 * `suspension` are `null`, and `plugin` is unset.
 *
 * Anything that belongs to a request or a response (`c.req`, `c.header()`,
 * `c.json()`, ...) throws a {@link ServerContextRequestError}.
 */
export class ServerContext extends Context<EnvVitNode> {
  /** @internal Use {@link withServerContext}. */
  constructor(waitUntil: (task: Promise<unknown>) => void) {
    // Hono asks for a request; the getters below keep it out of reach.
    super(new Request("http://localhost"), {
      env: {},
      executionCtx: {
        passThroughOnException: () => undefined,
        props: {},
        waitUntil,
      },
    });
  }

  readonly [NO_REQUEST] = true;

  override get body(): never {
    return refuse("body");
  }

  override get event(): never {
    return refuse("event");
  }

  override get header(): never {
    return refuse("header");
  }

  override get html(): never {
    return refuse("html");
  }

  override get json(): never {
    return refuse("json");
  }

  override get newResponse(): never {
    return refuse("newResponse");
  }

  override get notFound(): never {
    return refuse("notFound");
  }

  override get redirect(): never {
    return refuse("redirect");
  }

  override get render(): never {
    return refuse("render");
  }

  override get req(): never {
    return refuse("req");
  }

  override get res(): never {
    return refuse("res");
  }

  override set res(_response: Response | undefined) {
    refuse("res");
  }

  override get status(): never {
    return refuse("status");
  }

  override get text(): never {
    return refuse("text");
  }
}

/** Options of {@link withServerContext}. */
export interface ServerContextOptions {
  /**
   * A connected Redis client to use instead of opening one from the config's
   * `redis`. It stays open afterwards. `null` runs without Redis.
   */
  cacheClient?: CacheClient | null;
  /**
   * Closes the config's `dbProvider` at the end, after which that config can't
   * be used again in this process. Set it on the last call of a script: an open
   * postgres.js pool keeps a Node process running. Defaults to `false`, which
   * leaves the database to whoever created it. A `scopedDatabase` ignores it:
   * each call opens and closes its own client.
   */
  closeDatabase?: boolean;
}

const blockRegistries = new AsyncLocalStorage<BlockRegistry>();

const reportCleanupError = (what: string, error: unknown): void => {
  // oxlint-disable-next-line no-console
  console.error(`[VitNode] ${what} failed in withServerContext():`, error);
};

/** What one call opened, closed in reverse order. */
const createOwnedResources = () => {
  const owned: { close: () => Promise<void>; name: string }[] = [];

  return {
    add: (name: string, close: () => Promise<void>): void => {
      owned.push({ close, name });
    },
    /** Never throws, so it cannot replace the error that ended the work. */
    closeAll: async (): Promise<void> => {
      for (
        let resource = owned.pop();
        resource !== undefined;
        resource = owned.pop()
      ) {
        try {
          // What was opened last may still use what was opened before it.
          // react-doctor-disable-next-line react-doctor/async-await-in-loop
          await resource.close();
        } catch (error) {
          reportCleanupError(`Closing the ${resource.name}`, error);
        }
      }
    },
  };
};

/** Work handed to `waitUntil`, which has no response to outlive here. */
const createBackgroundTasks = () => {
  const running = new Set<Promise<void>>();

  return {
    settle: async (): Promise<void> => {
      while (running.size > 0) await Promise.all(running);
    },
    track: (task: Promise<unknown>): void => {
      const settled = task
        .then(
          () => undefined,
          (error: unknown) => {
            reportCleanupError("Background work", error);
          },
        )
        .finally(() => {
          running.delete(settled);
        });
      running.add(settled);
    },
  };
};

/**
 * Runs `work` with the services of a VitNode API and without an HTTP server:
 * for scripts, imports and maintenance on Node or Bun. It validates the config
 * and registers the plugins exactly as `VitNodeAPI` does, then passes a
 * {@link ServerContext} on which `c.get("db")`, `c.get("queue")`,
 * `c.get("storage")` and the other models work, along with every content model
 * of the installed plugins.
 *
 * It starts nothing: no listener, cron schedule, queue worker or realtime
 * bridge. Queue tasks it dispatches are stored, and the running app picks them
 * up. Writes are otherwise ordinary ones, so events, notifications and search
 * indexing follow from them. Nobody is signed in, and that grants nothing:
 * pass an actor such as `CONTENT_SYSTEM_ACTOR` to the writes that take one.
 *
 * It closes what it opened when `work` settles or the start fails, in reverse
 * order: the Redis client from `redis` and `scopedDatabase` clients. The
 * config's database, storage and other adapters belong to the caller; see
 * {@link ServerContextOptions.closeDatabase}. Work that VitNode runs "after
 * the response" finishes first. A failed close is logged, never thrown, so
 * your own error or result always comes through.
 *
 * Keep `c` inside `work`. Settings and permissions are read once per context,
 * so give each batch of a long import its own call. Independent calls may run
 * at the same time. Run it from the folder of the app that owns the config:
 * plugin content modules and local uploads resolve from the working directory.
 * Server-only, and not for Cloudflare Workers.
 *
 * @returns Whatever `work` returns.
 * @throws What `work` throws; a configuration error `VitNodeAPI` would also
 * stop on; or an error when a localized content type's default language is not
 * in the database.
 *
 * @example
 * ```ts
 * import { CONTENT_SYSTEM_ACTOR } from "@vitnode/api/content/server";
 * import { withServerContext } from "@vitnode/api/server-context";
 * import { topicContent } from "@vitnode/forum/database/topics";
 *
 * import { vitNodeApiConfig } from "./vitnode.api.config";
 *
 * const topicId = await withServerContext(
 *   vitNodeApiConfig,
 *   async c => {
 *     const topics = topicContent.editorialService?.(c, {
 *       pluginId: "@vitnode/forum",
 *     });
 *     if (!topics) throw new Error("Topics have no editorial service.");
 *
 *     return await c.get("db").transaction(async tx => {
 *       const { row } = await topics.create(values, {
 *         actor: CONTENT_SYSTEM_ACTOR,
 *         tx,
 *       });
 *
 *       return row.id;
 *     });
 *   },
 *   { closeDatabase: true },
 * );
 * ```
 */
export const withServerContext = async <T>(
  config: VitNodeApiConfig,
  work: (c: ServerContext) => Promise<T> | T,
  options: ServerContextOptions = {},
): Promise<T> => {
  if (isWorkerdRuntime()) {
    throw new Error(
      "[VitNode] withServerContext() runs on Node and Bun only. On Cloudflare Workers use runWithVitNodeCloudflare(env, ctx, fn) from @vitnode/api/cloudflare/edge.",
    );
  }

  const owned = createOwnedResources();
  const background = createBackgroundTasks();

  const openRedis = async (
    redis: CacheConfig | undefined,
  ): Promise<CacheClient | null> => {
    const client = createCacheClient(redis);
    if (!client) return null;

    owned.add("Redis client", async () => {
      await closeCacheClient(client);
    });
    // Commands fail fast until the client is ready, and a lost invalidation
    // would leave the running app with the old value.
    if (!(await waitForCacheClient(client))) {
      // oxlint-disable-next-line no-console
      console.warn(
        "[VitNode] Redis is not reachable, so withServerContext() runs without it and the running app may show old values until they expire.",
      );
    }

    return client;
  };

  const openPageCache = async (
    resources: Map<unknown, ScopedResource>,
    cacheClient: CacheClient | null,
  ): Promise<void> => {
    if (!config.pageCache) return;

    const { REDIS_PASSWORD: password, REDIS_URL: url } = process.env;
    const client =
      cacheClient ??
      (url && options.cacheClient === undefined
        ? await openRedis({ password, url })
        : null);
    if (!client) {
      // oxlint-disable-next-line no-console
      console.warn(
        '[VitNode] `pageCache.storage` is "redis" but there is no Redis client, so content writes in withServerContext() cannot invalidate cached pages.',
      );

      return;
    }

    scopePageCacheStore(resources, createRedisPageCacheStore(client), {
      maxLifetime: config.pageCache.maxLifetime ?? 86_400,
    });
  };

  try {
    if (options.closeDatabase && !isScopedDatabase(config.dbProvider)) {
      owned.add("database", async () => {
        await closeDatabase(config.dbProvider);
      });
    }

    const { blockRegistry, plugins } = prepareApiPlugins(config);
    const cacheClient =
      options.cacheClient === undefined
        ? await openRedis(config.redis)
        : options.cacheClient;
    const services = createServerServices({ ...config, cacheClient, plugins });

    // `scopedDatabase` keeps its client here instead of one per process.
    const resources = new Map<unknown, ScopedResource>();
    await openPageCache(resources, cacheClient);
    owned.add("scoped resources", async () => {
      const opened = [...resources.values()].reverse();
      resources.clear();
      for (const { dispose } of opened) {
        try {
          // In reverse order, like the resources above.
          // react-doctor-disable-next-line react-doctor/async-await-in-loop
          await dispose?.();
        } catch (error) {
          reportCleanupError("Closing a scoped resource", error);
        }
      }
    });

    setBlockRegistryScope(() => blockRegistries.getStore());

    return await runInRealtimeScope(
      {
        keepAlive: background.track,
        resources,
        runtime: currentRealtimeRuntime(),
      },
      async () =>
        await blockRegistries.run(blockRegistry, async () => {
          const c = new ServerContext(background.track);
          c.set("ipAddress", "127.0.0.1");
          c.set("user", null);
          c.set("suspension", null);
          c.set("admin", null);
          c.set("adminSessionExpiresAt", null);
          c.set("log", loggerMiddleware(c));
          await services.attach(c);

          return await work(c);
        }),
    );
  } finally {
    await background.settle();
    await owned.closeAll();
  }
};
