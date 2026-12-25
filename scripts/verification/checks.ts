import { createHash } from "node:crypto";

import type { ReasonCode } from "./errors.ts";
import type { DisposablePostgres } from "./runtime/postgres.ts";

import { VerificationError } from "./errors.ts";

/** What `drizzle` and the bootstrap leave in a database. */
export const readSchema = async (
  database: DisposablePostgres,
  name?: string,
) => {
  const [[tables, users, roles]] = await database.query(
    `select (select count(*) from information_schema.tables
              where table_schema = 'public'),
            (select count(*) from core_users),
            (select count(*) from core_roles)`,
    name,
  );
  const columns = await database.query(
    `select table_name, column_name, data_type, is_nullable, column_default
       from information_schema.columns where table_schema = 'public'
      order by table_name, column_name`,
    name,
  );
  const journal = await database.query(
    "select name, hash from drizzle.__drizzle_migrations order by id",
    name,
  );

  return {
    columns: createHash("sha256").update(JSON.stringify(columns)).digest("hex"),
    journal: journal.map(row => row.join(" ")),
    roles: Number(roles),
    tables: Number(tables),
    users: Number(users),
  };
};

export const expectEqual = (
  reason: ReasonCode,
  message: string,
  actual: unknown,
  expected: unknown,
): void => {
  if (JSON.stringify(actual) === JSON.stringify(expected)) return;
  throw new VerificationError(reason, message, [
    `expected ${JSON.stringify(expected)}`,
    `observed ${JSON.stringify(actual)}`,
  ]);
};
