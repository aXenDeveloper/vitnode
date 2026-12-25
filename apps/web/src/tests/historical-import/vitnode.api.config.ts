// The host's API config, with the real forum plugin and stand-ins for every
// service: PostgreSQL is an in-memory database that is saved between processes,
// and files are stored on disk. Copied into the consumer by
// `../historical-import.test.ts`, with `memory-db.ts` of the API's tests.
import type { SSOApiPlugin } from '@vitnode/api/models/sso'
import type { ServerContext } from '@vitnode/api/server-context'
import type { SQL } from 'drizzle-orm'

import { LocalStorageAdapter } from '@vitnode/api/adapters/storage/local'
import {
  core_content_access_rule_roles,
  core_content_access_rules,
} from '@vitnode/api/database/content-access'
import { core_content_containers } from '@vitnode/api/database/content-containers'
import { core_languages } from '@vitnode/api/database/languages'
import {
  core_profile_field_categories,
  core_profile_fields,
} from '@vitnode/api/database/profile-fields'
import { core_reactions } from '@vitnode/api/database/reactions'
import { core_roles } from '@vitnode/api/database/roles'
import { core_tags } from '@vitnode/api/database/tags'
import {
  core_users,
  core_users_secondary_roles,
} from '@vitnode/api/database/users'
import { buildApiConfig } from '@vitnode/api/vitnode.config'
import { forumApiPlugin } from '@vitnode/forum/config.api'
import { eq, getTableName, type Table } from 'drizzle-orm'
import { PgDialect } from 'drizzle-orm/pg-core/dialect'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { deserialize, serialize } from 'node:v8'

type Rows = Record<string, unknown>[]
type Database = ServerContext['var']['db']
interface MemoryDb {
  db: object
  rows: (table: Table) => Rows
}

export const USER = {
  ADMIN: 9,
  AUTHOR: 3,
  KEEPER: 8,
  READER: 5,
  UPLOADER: 7,
} as const
/** Read by members. Only the keeper's second role downloads from it. */
export const FORUM = 1
export const ROLE = { GUEST: 2, KEEPER: 4, MEMBER: 1, ROOT: 3 } as const
/** Twice what a forum allows by itself. */
export const TAGS_MAX = 10
const SNAPSHOT = 'database.bin'

const seed: [Table, Rows][] = [
  [
    core_roles,
    Object.values(ROLE).map((id) => ({
      allowEditOwnContent: true,
      allowMentions: true,
      default: id === ROLE.MEMBER,
      guest: id === ROLE.GUEST,
      id,
      maxMentionsPerItem: 20,
      root: id === ROLE.ROOT,
    })),
  ],
  [
    core_users,
    Object.values(USER).map((id) => ({
      avatarColor: '000000',
      email: `${id}@example.com`,
      emailVerified: true,
      id,
      joinedAt: new Date('2020-01-01T00:00:00Z'),
      language: 'en',
      name: `User ${id}`,
      nameCode: `user-${id}`,
      reputation: 0,
      roleId: id === USER.ADMIN ? ROLE.ROOT : ROLE.MEMBER,
    })),
  ],
  [
    core_languages,
    [
      { code: 'en', default: true, id: 1, name: 'English' },
      { code: 'pl', default: false, id: 2, name: 'Polski' },
    ],
  ],
  [core_users_secondary_roles, [{ roleId: ROLE.KEEPER, userId: USER.KEEPER }]],
  [
    core_content_containers,
    [
      {
        createdAt: new Date('2020-01-01T00:00:00Z'),
        definitionId: 'forum.forums',
        id: FORUM,
        metadata: {},
        name: 'Archive',
        parentId: null,
        pluginId: '@vitnode/forum',
        policies: {},
        position: 0,
        slug: 'archive',
        translations: {},
        updatedAt: new Date('2020-01-01T00:00:00Z'),
      },
    ],
  ],
  [
    core_content_access_rules,
    [
      { action: 'read', id: 1, mode: 'members' },
      { action: 'downloadAttachments', id: 2, mode: 'roles' },
    ].map((rule) => ({
      ...rule,
      family: 'forum.forums',
      scopeId: String(FORUM),
    })),
  ],
  [core_content_access_rule_roles, [{ roleId: ROLE.KEEPER, ruleId: 2 }]],
  [
    core_tags,
    Array.from({ length: 12 }, (_, index) => ({
      id: index + 1,
      key: `tag-${index + 1}`,
      label: `Tag ${index + 1}`,
      slug: `tag-${index + 1}`,
      status: 'active',
    })),
  ],
  [
    core_reactions,
    [
      ['like', 1],
      ['love', 5],
    ].map(([code, points], index) => ({
      allRoles: true,
      code,
      enabled: true,
      icon: 'emoji:x',
      id: index + 1,
      kind: 'emoji',
      points,
      position: index,
    })),
  ],
  [
    core_profile_field_categories,
    [
      {
        id: 1,
        label: [{ languageCode: 'en', value: 'About' }],
        position: 0,
      },
    ],
  ],
  [
    core_profile_fields,
    ['firstName', 'lastName'].map((key, position) => ({
      audience: 'staff',
      categoryId: 1,
      description: [],
      editableBy: 'member',
      id: position + 1,
      key,
      label: [],
      position,
      required: false,
      roleIds: [],
      settings: {},
      status: 'disabled',
      type: 'text',
      version: 1,
    })),
  ],
]

/** All the seed of an in-memory database needs to know about a table. */
const named = (name: string) =>
  ({ [Symbol.for('drizzle:OriginalName')]: name }) as unknown as Table

const saved = existsSync(SNAPSHOT)
  ? (deserialize(readFileSync(SNAPSHOT)) as [string, Rows][])
  : undefined
const source = './memory-db.ts'
const { createMemoryDb } = (await import(source)) as {
  createMemoryDb: (seed: [Table, Rows][]) => MemoryDb
}
const memory = createMemoryDb(
  saved?.map(([name, rows]) => [named(name), rows]) ?? seed,
)

// Rows of a table this process didn't write to are saved as they were read.
const tables = new Map<string, Table>(
  saved ? [] : seed.map(([table]) => [getTableName(table), table]),
)
export const rowsOf = (table: Table): Rows => memory.rows(table)
/** Rows of every table this process wrote to, by its name. */
export const tableCounts = (): Record<string, number> =>
  Object.fromEntries(
    [...tables].map(([name, table]) => [name, rowsOf(table).length]),
  )
const save = () => {
  const rows = new Map(saved)
  for (const [name, table] of tables) rows.set(name, rowsOf(table))
  writeFileSync(SNAPSHOT, serialize([...rows]))
}

// A process that dies inside a transaction leaves what was committed before it.
let transactions = 0
process.on('exit', () => {
  if (transactions === 0) save()
})

const dialect = new PgDialect()
const connect = (session: object, inTransaction = false): object =>
  new Proxy(session, {
    get: (target, property) => {
      const value: unknown = Reflect.get(target, property)
      if (typeof value !== 'function') return value
      const call = (...args: unknown[]): unknown =>
        Reflect.apply(value, target, args)
      if (property === 'execute') {
        return async (query: SQL) => {
          const { params, sql } = dialect.sqlToQuery(query)
          // `UPDATE ... FROM (VALUES ...)` of the recount: ids and totals.
          if (sql.startsWith('UPDATE') && sql.includes('reputation')) {
            for (let index = 0; index < params.length; index += 2) {
              const total = { reputation: params[index + 1] as number }
              await (connect(target, inTransaction) as Database)
                .update(core_users)
                .set(total)
                .where(eq(core_users.id, params[index] as number))
            }

            return []
          }
          // The id in a topic's address comes from the table's sequence.
          if (!sql.includes('nextval')) return await call(query)
          const { forum_topics } =
            await import('@vitnode/forum/database/topics')

          return [{ id: 101 + rowsOf(forum_topics).length }]
        }
      }
      if (property === 'transaction') {
        return async (run: (tx: object) => Promise<unknown>) => {
          if (!inTransaction && transactions === 0) save()
          if (!inTransaction) transactions++
          try {
            return await call(
              async (tx: object) => await run(connect(tx, true)),
            )
          } finally {
            if (!inTransaction) transactions--
          }
        }
      }
      if (['delete', 'insert', 'update'].includes(String(property))) {
        return (table: Table) => {
          tables.set(getTableName(table), table)
          const statement = call(table) as object
          if (getTableName(table) !== 'forum_topics') return statement

          // Drizzle ignores a key that is no column. Tags have a table of
          // their own.
          return new Proxy(statement, {
            get: (insert, key) =>
              key === 'values'
                ? ({ tags: _tags, ...row }: Record<string, unknown>) =>
                    (insert as { values: (row: object) => unknown }).values(row)
                : Reflect.get(insert, key),
          })
        }
      }

      return call
    },
  })

export const events: string[] = []

/** Says that whoever comes back with a code is the account of that id. */
const provider: SSOApiPlugin = {
  fetchToken: async (code) =>
    await Promise.resolve({ access_token: code, token_type: 'Bearer' }),
  fetchUser: async ({ access_token }) =>
    await Promise.resolve({ id: access_token }),
  getUrl: ({ state }) => `https://provider.example/?state=${state}`,
  id: 'steam',
  name: 'Steam',
}

export const vitNodeApiConfig = buildApiConfig({
  authorization: { ssoAdapters: [provider] },
  dbProvider: Object.assign(connect(memory.db), {
    $client: { end: async () => await Promise.resolve() },
  }) as never,
  events: {
    adapter: {
      name: 'spy',
      publish: async (_c, { eventId, name }) => {
        events.push(name)

        return await Promise.resolve({
          delivered: 0,
          eventId,
          failures: [],
          status: 'delivered' as const,
        })
      },
    },
  },
  metadata: { title: 'Archive' },
  plugins: [forumApiPlugin({ topicTagsMax: TAGS_MAX })],
  storage: { adapter: LocalStorageAdapter() },
})
