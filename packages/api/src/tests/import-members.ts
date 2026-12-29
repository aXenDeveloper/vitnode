import type { Table } from "drizzle-orm";
import type { Context } from "hono";

import { camelCase } from "drizzle-orm/pg-core";

import { core_admin_permissions } from "@/database/admins";
import { core_audit_logs } from "@/database/audit";
import { core_languages, core_languages_words } from "@/database/languages";
import { core_moderators_permissions } from "@/database/moderators";
import { core_roles } from "@/database/roles";
import {
  core_users,
  core_users_secondary_roles,
  core_users_sso,
} from "@/database/users";
import { createMemoryDb } from "@/tests/memory-db";

/**
 * A site with an administrator and one member, for scripts that import roles,
 * accounts and connections in a transaction of their own. The context's own
 * database refuses every statement, so nothing can slip past that transaction.
 */
export const ROLE = {
  /** Holds an AdminCP entry without any permission. */
  ADMIN: 4,
  GUEST: 3,
  MEMBER: 2,
  /** Holds a moderator entry. */
  MODERATOR: 5,
  READER: 6,
  ROOT: 1,
  WRITER: 7,
} as const;
export const USER = { MEMBER: 12, ROOT: 11 } as const;
const PLAIN_ROLE_NAMES = {
  [ROLE.ADMIN]: "Site Staff",
  [ROLE.READER]: "Reader",
};

/** What a host keeps about its own import: one row per source record. */
export const archive_members = camelCase.table("test_archive_members", t => ({
  sourceId: t.varchar({ length: 100 }).primaryKey(),
  targetId: t.integer().notNull(),
}));

export type ImportTransaction = Omit<Context["var"]["db"], "$client">;

const userRow = (id: number, name: string, roleId: number) => ({
  authRevision: 0,
  avatarColor: "000000",
  email: `${name.toLowerCase()}@example.com`,
  emailVerified: true,
  id,
  name,
  nameCode: name,
  roleId,
});

export const createImportMembersWorld = ({
  core = {},
  seed = [],
  storage,
  users = [
    userRow(USER.ROOT, "Root", ROLE.ROOT),
    userRow(USER.MEMBER, "Member", ROLE.MEMBER),
  ],
}: {
  /** Registries of the app's config. */
  core?: object;
  /** Instead of, or beside, the tables below. */
  seed?: [Table, readonly object[]][];
  storage?: object;
  users?: readonly object[];
} = {}) => {
  const memory = createMemoryDb([
    [
      core_roles,
      Object.values(ROLE).map(id => ({
        default: id === ROLE.MEMBER,
        guest: id === ROLE.GUEST,
        id,
        root: id === ROLE.ROOT,
      })),
    ],
    [core_users, users],
    [core_users_secondary_roles, []],
    [core_users_sso, []],
    [core_admin_permissions, [{ id: 1, permissions: [], roleId: ROLE.ADMIN }]],
    [
      core_moderators_permissions,
      [{ id: 1, permissions: [], roleId: ROLE.MODERATOR }],
    ],
    [
      core_languages,
      ["de", "en", "pl"].map((code, index) => ({ code, id: index + 1 })),
    ],
    [
      core_languages_words,
      Object.entries(PLAIN_ROLE_NAMES).map(([itemId, value]) => ({
        itemId: Number(itemId),
        languageCode: "en",
        pluginCode: "core",
        tableName: "core_roles",
        value,
        variable: "name",
      })),
    ],
    ...seed,
  ]);
  const emitted: string[] = [];
  const variables: Record<string, unknown> = {
    core: {
      authorization: { ssoAdapters: [{ id: "google" }, { id: "steam" }] },
      i18n: { locales: [{ code: "en" }, { code: "de", enabled: false }] },
      ...core,
    },
    db: new Proxy(
      {},
      {
        get: (_, property) => {
          throw new Error(
            `Read c.get("db").${String(property)} instead of the transaction.`,
          );
        },
      },
    ),
    events: {
      emit: async ({ name }: { name: string }) => {
        emitted.push(name);

        return await Promise.resolve({ failures: [] });
      },
    },
    storage,
  };

  const contextOf = (values: Record<string, unknown>) =>
    ({ get: (key: string) => values[key] }) as unknown as Context;
  const tables = [
    core_audit_logs,
    core_languages_words,
    core_roles,
    core_users,
    core_users_secondary_roles,
    core_users_sso,
    archive_members,
    ...seed.map(([table]) => table),
  ];

  return {
    c: contextOf(variables),
    emitted,
    memory,
    rows: memory.rows,
    /** A request of the running app, with a database of its own. */
    site: contextOf({ ...variables, db: memory.db }),
    /** Everything an import can write to, to show that nothing did. */
    snapshot: () => tables.map(table => memory.rows(table)),
    transaction: async <T>(run: (tx: ImportTransaction) => Promise<T>) =>
      await memory.db.transaction(
        async tx => await run(tx as ImportTransaction),
      ),
  };
};

export type ImportMembersWorld = ReturnType<typeof createImportMembersWorld>;

const onInsert = (
  tx: ImportTransaction,
  table: Table,
  run: () => void,
): ImportTransaction =>
  new Proxy(tx, {
    get: (target, property) => {
      const value: unknown = Reflect.get(target, property);
      if (property !== "insert") return value;

      return (into: Table) => {
        if (into === table) run();

        return target.insert(into as never);
      };
    },
  });

/** `tx`, where every insert into `table` fails with `error`. */
export const failingInsert = (
  tx: ImportTransaction,
  table: Table,
  error: Error,
): ImportTransaction =>
  onInsert(tx, table, () => {
    throw error;
  });

/** `tx`, where somebody else stores `rival` right before the first insert into `table`. */
export const racedInsert = (
  tx: ImportTransaction,
  table: Table,
  rival: object,
): ImportTransaction => {
  let raced = false;

  return onInsert(tx, table, () => {
    if (raced) return;
    raced = true;
    // Statements run in the order they are awaited, so this one is first.
    void Promise.resolve(tx.insert(table as never).values(rival as never));
  });
};
