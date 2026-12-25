// The host's API config, with the real forum plugin and stand-ins for every
// service: PostgreSQL is an in-memory database that is saved between processes,
// and files are stored on disk. Copied into the consumer by
// `../historical-import.test.ts`, with `memory-db.ts` of the API's tests.
import type { SQL } from 'drizzle-orm'

import { LocalStorageAdapter } from '@vitnode/api/adapters/storage/local'
import {
  core_content_access_rule_roles,
  core_content_access_rules,
} from '@vitnode/api/database/content-access'
import { core_content_containers } from '@vitnode/api/database/content-containers'
import { core_roles } from '@vitnode/api/database/roles'
import {
  core_users,
  core_users_secondary_roles,
} from '@vitnode/api/database/users'
import { buildApiConfig } from '@vitnode/api/vitnode.config'
import { forumApiPlugin } from '@vitnode/forum/config.api'
import { getTableName, type Table } from 'drizzle-orm'
import { PgDialect } from 'drizzle-orm/pg-core/dialect'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { deserialize, serialize } from 'node:v8'

type Rows = Record<string, unknown>[]
interface MemoryDb {
  db: object
  rows: (table: Table) => Rows
}

export const USER = { AUTHOR: 3, KEEPER: 8, READER: 5, UPLOADER: 7 } as const
/** Read by members. Only the keeper's second role downloads from it. */
export const FORUM = 1
const ROLE = { GUEST: 2, KEEPER: 4, MEMBER: 1 }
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
      root: false,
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
      roleId: ROLE.MEMBER,
    })),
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
          // The id in a topic's address comes from the table's sequence.
          if (!dialect.sqlToQuery(query).sql.includes('nextval')) {
            return await call(query)
          }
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

          return call(table)
        }
      }

      return call
    },
  })

export const events: string[] = []

export const vitNodeApiConfig = buildApiConfig({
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
  plugins: [forumApiPlugin()],
  storage: { adapter: LocalStorageAdapter() },
})
