import type { AnyRelations } from "drizzle-orm/relations";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import type { PostgresDatabase } from "@/lib/postgres-database";

import type { RunStatement } from "./rollback-client.server";

import { createRollbackClient } from "./rollback-client.server";

/** Waiting longer than this for a row a running site holds is no use. */
const LOCK_TIMEOUT_MS = 2000;
const STATEMENT_TIMEOUT_MS = 5000;
/** The server ends the transaction itself when this process hangs. */
const IDLE_TIMEOUT_MS = 15_000;

const LOOPBACK = new Set(["127.0.0.1", "::1", "[::1]", "localhost"]);

/** Where a database is, and how to sign in to it. */
export interface DatabaseAddress {
  database: string;
  host: string;
  password: string | undefined;
  port: number;
  ssl: unknown;
  user: string;
}

const first = (value: unknown): unknown =>
  Array.isArray(value) ? (value as unknown[])[0] : value;

const textOf = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;

/** The address the app's own client connects to; `null` for an unknown driver. */
export const databaseAddressOf = (db: object): DatabaseAddress | null => {
  const client: unknown = Reflect.get(db, "$client");
  if (typeof client !== "object" && typeof client !== "function") return null;
  const options: unknown = client && Reflect.get(client, "options");
  if (typeof options !== "object" || options === null) return null;
  // postgres.js and Bun.SQL name them differently.
  const read = (...names: string[]) =>
    names.map(name => first(Reflect.get(options, name))).find(Boolean);
  const database = textOf(read("database"));
  const user = textOf(read("user", "username"));
  if (database === undefined || user === undefined) return null;

  return {
    database,
    host: textOf(read("path", "host", "hostname")) ?? "localhost",
    password: textOf(read("pass", "password")),
    port: Number(read("port") ?? 5432),
    ssl: read("ssl", "tls"),
    user,
  };
};

/** On this computer: a loopback address or a socket file. */
export const isLocalDatabase = ({
  host,
}: Pick<DatabaseAddress, "host">): boolean =>
  LOOPBACK.has(host) || host.startsWith("/");

export interface TrialDatabase {
  db: PostgresDatabase<AnyRelations>;
  /**
   * Undoes everything, makes sure Postgres did, and closes the connection.
   * Safe to call twice.
   */
  rollback: () => Promise<void>;
}

/**
 * Opens one connection with one transaction, and a database whose queries all
 * run in it. The transaction is never committed: when the connection closes for
 * any reason, Postgres undoes it too.
 */
export const openTrialDatabase = async (
  { ssl, ...address }: DatabaseAddress,
  relations: AnyRelations,
): Promise<TrialDatabase> => {
  const sql = postgres({
    ...address,
    connect_timeout: 5,
    connection: {
      application_name: "vitnode check --try",
      idle_in_transaction_session_timeout: IDLE_TIMEOUT_MS,
      lock_timeout: LOCK_TIMEOUT_MS,
      statement_timeout: STATEMENT_TIMEOUT_MS,
    },
    max: 1,
    onnotice: () => undefined,
    ...(ssl ? { ssl: ssl as "require" } : {}),
  });
  const connection = await sql.reserve();
  await connection.unsafe("begin");
  const [{ id }] = await connection.unsafe<{ id: string }[]>(
    "select pg_current_xact_id()::text as id",
  );

  let isClosed = false;
  const run: RunStatement = async ({ mode, params, prepare, text }) => {
    // After the rollback a statement would be on its own, and stay.
    if (isClosed) throw new Error("The trial is over.");
    const query = connection.unsafe(text, params as never[], { prepare });

    return mode === "objects"
      ? await query
      : mode === "raw"
        ? await query.raw()
        : await query.values();
  };
  const client = createRollbackClient(run, {
    end: async () => Promise.resolve(),
    json: sql.json,
    options: sql.options,
  });
  let ended: Promise<void> | undefined;

  return {
    db: drizzle({
      client: client as unknown as typeof sql,
      relations,
    }) as PostgresDatabase<AnyRelations>,
    rollback: async () => {
      ended ??= (async () => {
        isClosed = true;
        try {
          // Waits for the query that runs, which has a time limit of its own.
          await connection.unsafe("rollback");
          const [{ status }] = await connection.unsafe<{ status: string }[]>(
            "select pg_xact_status($1::text::xid8) as status",
            [id],
          );
          if (status !== "aborted") {
            throw new Error(
              `The transaction of the trial is ${status}, not undone. Look for accounts called trial-… in AdminCP → Users.`,
            );
          }
        } finally {
          connection.release();
          await sql.end({ timeout: 1 });
        }
      })();

      await ended;
    },
  };
};
