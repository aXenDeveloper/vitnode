/**
 * Closes the connections behind a Drizzle database, whichever driver opened
 * them: postgres.js and `Bun.SQL` both answer `$client.end({ timeout })`. A
 * database without `$client.end` is left alone. Closing twice is safe.
 *
 * Close only a database your code opened. Queries still running get `timeout`
 * seconds to finish, and a closed database accepts no new ones. Server-only.
 *
 * @example
 * ```ts
 * import { closeDatabase } from "@vitnode/api/lib/close-database";
 *
 * await closeDatabase(vitNodeApiConfig.dbProvider);
 * ```
 */
export const closeDatabase = async (
  database: object,
  { timeout = 5 }: { timeout?: number } = {},
): Promise<void> => {
  const client: unknown = Reflect.get(database, "$client");
  if (typeof client !== "object" && typeof client !== "function") return;
  if (client === null) return;
  const end: unknown = Reflect.get(client, "end");
  if (typeof end === "function") {
    await (end as (options: { timeout: number }) => Promise<void>).call(
      client,
      { timeout },
    );
  }
};
