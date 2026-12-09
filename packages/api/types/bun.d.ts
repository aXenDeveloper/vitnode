/**
 * Stand-in for the `bun` module's types, mapped in `tsconfig.json` `paths`.
 *
 * `lib/postgres-database.ts` builds the Bun.SQL database from Drizzle's
 * bun-sql session and codecs, whose declarations import `SQL` (and friends)
 * from `bun`. Resolved for real, that pulls Bun's global declarations into
 * this package's program, where they replace Node's (`ReadableStream`,
 * `process.versions`...) for every file. This package targets Node, Bun and
 * Workers alike, so it sees those clients as opaque objects instead.
 */
export type SQL = object;
export type SavepointSQL = object;
export type TransactionSQL = object;
