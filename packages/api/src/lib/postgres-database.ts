import type { Logger } from "drizzle-orm/logger";
import type { AnyRelations, EmptyRelations } from "drizzle-orm/relations";

import { bunSqlPgCodecs } from "drizzle-orm/bun-sql/postgres/codecs";
import { BunSQLSession } from "drizzle-orm/bun-sql/postgres/session";
import { entityKind } from "drizzle-orm/entity";
import { DefaultLogger } from "drizzle-orm/logger";
import { PgAsyncDatabase } from "drizzle-orm/pg-core/async/db";
import { PgDialect } from "drizzle-orm/pg-core/dialect";
import { drizzle as drizzlePostgresJs } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { currentRealtimeScope, isWorkerdRuntime } from "@/ws/runtime";

import { processSingleton, releaseProcessSingleton } from "./process-singleton";
import { queryTiming } from "./query-timing";

/** The driver {@link postgresDatabase} opens connections with. */
export type PostgresDriver = "bun-sql" | "postgres-js";

/** Options of {@link postgresDatabase}, the same for both drivers. */
export interface PostgresDatabaseOptions<
  TRelations extends AnyRelations = EmptyRelations,
> {
  /**
   * `"auto"` (default): Bun's built-in `Bun.SQL` client when the process runs
   * on Bun, `postgres.js` everywhere else (Node, Cloudflare Workers). Name a
   * driver to pin it; `"bun-sql"` throws outside Bun.
   */
  driver?: "auto" | PostgresDriver;
  /**
   * Seconds before an unused connection is closed. `0`/unset keeps it open
   * (`postgres.js`) or uses Bun's default.
   */
  idleTimeout?: number;
  /** Logs every query: `true` for Drizzle's console logger, or your own. */
  logger?: boolean | Logger;
  /** The most connections this process holds open. Defaults to `10`. */
  max?: number;
  /**
   * Named prepared statements, on by default. Turn them off behind a
   * transaction-mode pooler (PgBouncer, the Supabase pooler on 6543).
   */
  prepare?: boolean;
  /** Drizzle relations, e.g. `coreRelations`. */
  relations?: TRelations;
  /** The connection string, e.g. `process.env.POSTGRES_URL`. */
  url: string;
}

/**
 * The database type `dbProvider` declares. A `Bun.SQL` database is returned
 * under it too: VitNode only uses what the two drivers share - the query
 * builders, transactions, and `execute` resolving to an array of rows. Code
 * that reaches for `postgres.js`-only extras on a result (`count`,
 * `columns`) or on `$client` must not assume them.
 */
export type PostgresDatabase<TRelations extends AnyRelations = EmptyRelations> =
  ReturnType<typeof drizzlePostgresJs<TRelations>>;

/** What both drivers' clients share here. */
interface PostgresClient {
  end: (options?: { timeout?: number }) => Promise<void>;
}

type BunSQLConstructor = new (options: {
  idleTimeout?: number;
  max?: number;
  prepare?: boolean;
  url: string;
}) => PostgresClient;

/** `Bun.SQL` when running on Bun, read from the global so nothing imports `bun`. */
const bunSqlConstructor = (): BunSQLConstructor | undefined => {
  const bun: unknown = Reflect.get(globalThis, "Bun");
  if (typeof bun !== "object" || bun === null) return undefined;
  const sql: unknown = Reflect.get(bun, "SQL");

  return typeof sql === "function" ? (sql as BunSQLConstructor) : undefined;
};

/** Which driver `driver` resolves to in this process. */
export const resolvePostgresDriver = (
  driver: PostgresDatabaseOptions["driver"] = "auto",
): PostgresDriver => {
  if (driver !== "auto") return driver;

  return bunSqlConstructor() ? "bun-sql" : "postgres-js";
};

/**
 * Opens the driver's client, or in development returns the one already open
 * with the same options. The dev server evaluates the config again on every hot
 * update, and a pool of its own each time would leave the previous one's
 * connections open until Postgres runs out of them. Production evaluates the
 * config once, so every call there keeps a pool of its own.
 *
 * Never shared inside a scope that closes its own client (`scopedDatabase`).
 */
const openClient = <TClient extends PostgresClient>(
  driver: PostgresDriver,
  options: object,
  create: () => TClient,
): TClient => {
  if (
    process.env.NODE_ENV !== "development" ||
    isWorkerdRuntime() ||
    currentRealtimeScope()?.resources
  ) {
    return create();
  }

  const key = `postgres:${driver}:${JSON.stringify(options)}`;

  return processSingleton(key, () => {
    const client = create();
    const end = client.end;
    // A closed client accepts no queries, so the next call needs a new one.
    client.end = async closeOptions => {
      releaseProcessSingleton(key);
      await end.call(client, closeOptions);
    };

    return client;
  });
};

class BunSQLDatabase extends PgAsyncDatabase<never, AnyRelations> {
  static override readonly [entityKind]: string = "BunSQLDatabase";
}

const resolveLogger = (logger: boolean | Logger | undefined) => {
  if (logger === true) return new DefaultLogger();

  return logger === false ? undefined : logger;
};

/**
 * Builds the Drizzle database `drizzle-orm/bun-sql` would, without importing
 * that entry: it imports the `bun` module at load, which Node and Workers
 * bundles cannot resolve. The pieces used here import nothing runtime-specific.
 */
const bunSqlDatabase = <TRelations extends AnyRelations>(
  SQL: BunSQLConstructor,
  {
    idleTimeout,
    logger,
    max = 10,
    prepare,
    relations,
    url,
  }: PostgresDatabaseOptions<TRelations>,
): PostgresDatabase<TRelations> => {
  const clientOptions = {
    url,
    max,
    ...(idleTimeout ? { idleTimeout } : {}),
    ...(prepare === undefined ? {} : { prepare }),
  };
  const client = openClient(
    "bun-sql",
    clientOptions,
    () => new SQL(clientOptions),
  );
  const dialect = new PgDialect({ codecs: bunSqlPgCodecs(client) });
  const schema = relations ?? {};
  const session = new BunSQLSession(client, dialect, schema, {
    logger: resolveLogger(logger),
  });
  const db = new BunSQLDatabase(dialect, session as never, schema, false, true);

  return Object.assign(db, {
    $client: client,
  }) as unknown as PostgresDatabase<TRelations>;
};

/**
 * The Postgres database for `dbProvider`, on the fastest driver the runtime
 * has: Bun's native `Bun.SQL` on Bun, `postgres.js` on Node and Cloudflare
 * Workers. Same options, same Drizzle API and the same Postgres error codes
 * (see `pgErrorCode`) either way. Server-only.
 *
 * On Workers keep wrapping it in `scopedDatabase`, which gives every request
 * its own client.
 *
 * In development, calls with the same connection options share one pool, so hot
 * updates don't pile up connections. Closing it closes it for all of them.
 *
 * Measured against `postgres.js` on the same Bun process, `Bun.SQL` serves
 * simple reads about twice as fast and spends roughly half the CPU per query.
 *
 * @example
 * ```ts
 * import { coreRelations } from "@vitnode/api/database/relations";
 * import { postgresDatabase } from "@vitnode/api/lib/postgres-database";
 *
 * dbProvider: postgresDatabase({
 *   url: process.env.POSTGRES_URL,
 *   relations: coreRelations,
 *   max: 20,
 * }),
 * ```
 *
 * @throws {Error} When `driver: "bun-sql"` is asked for outside Bun.
 */
export const postgresDatabase = <
  TRelations extends AnyRelations = EmptyRelations,
>(
  options: PostgresDatabaseOptions<TRelations>,
): PostgresDatabase<TRelations> => {
  const driver = resolvePostgresDriver(options.driver);
  const logger = options.logger ?? queryTiming?.logger;

  if (driver === "bun-sql") {
    const SQL = bunSqlConstructor();
    if (!SQL) {
      throw new Error(
        '[VitNode] postgresDatabase({ driver: "bun-sql" }) needs the Bun runtime. Use driver: "auto" to fall back to postgres.js elsewhere.',
      );
    }

    return bunSqlDatabase(SQL, { ...options, logger });
  }

  const { idleTimeout, max, prepare, relations, url } = options;

  const clientOptions = {
    ...(max === undefined ? {} : { max }),
    ...(idleTimeout === undefined ? {} : { idle_timeout: idleTimeout }),
    ...(prepare === undefined ? {} : { prepare }),
  };

  return drizzlePostgresJs<TRelations>({
    client: openClient("postgres-js", { url, ...clientOptions }, () =>
      postgres(url, { ...clientOptions, onnotice: () => undefined }),
    ),
    ...(relations ? { relations } : {}),
    ...(logger === undefined ? {} : { logger }),
  });
};
