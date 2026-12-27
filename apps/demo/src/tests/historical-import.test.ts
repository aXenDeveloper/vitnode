import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, describe, it } from 'node:test'

/**
 * An app outside this repository that imports old discussions: the packages as
 * they would be published, the code of the guide as it is printed, and separate
 * processes for the import and for the app. Only the services are stand-ins,
 * see `historical-import/vitnode.api.config.ts`.
 */
const demo = join(import.meta.dirname, '..', '..')
const repository = join(demo, '..', '..')
const GUIDE = join(demo, 'content/docs/content-engine/historical-content.mdx')
const PACKAGES = {
  '@vitnode/api': 'packages/api',
  '@vitnode/config': 'packages/config',
  '@vitnode/core': 'packages/vitnode',
  '@vitnode/forum': 'plugins/forum',
}

/** The member the reply mentions. */
const MENTIONED = 5

interface Ids {
  fileId: number
  replyId: number
  topicId: number
}
interface Answer {
  body: string
  status: number
}
interface Reply {
  author: unknown
  authorAttribution: unknown
  body: { content: { attrs: Record<string, unknown> }[] }
  createdAt: string
}
interface Access {
  download: number
  file: null | string
  replies: { edges: Reply[] }
}
interface Stats {
  items: { commentCount: number }[]
}
interface Task {
  lastError: null | string
  name: string
  status: string
}
/** What `historical-import/app.ts` prints. */
interface AppReport {
  access: Record<'author' | 'guest' | 'keeper' | 'reader', Access>
  before: { stats: Stats; tasks: Task[] }
  cached: Stats
  created: Answer
  edit: Answer
  events: string[]
  fetched: string[]
  finished: {
    documents: { isPublic: boolean; itemType: string; title: string }[]
    events: string[]
    mentions: { notified: boolean; userId: number }[]
    notifications: number
    stats: Stats
    tasks: Task[]
  }
  forged: Answer[]
  ticks: number[]
  topic: Record<'createdAt' | 'publishedAt' | 'title' | 'updatedAt', string>
}

/** What `historical-import/members.ts` prints. */
interface MembersReport {
  before: Record<string, number>
  events: string[]
  failure: string
  left: Record<string, number>
  stored: {
    forumId: number
    members: Record<'active' | 'held' | 'restricted', number>
    refused: unknown[]
  }
}
/** What `historical-import/members-app.ts` prints. */
interface MembersAppReport {
  alias: [number, string]
  events: string[]
  fetched: string[]
  hashes: string[]
  held: [number, string]
  provider: [number, string][]
  seen: Record<
    string,
    { create: number; detail: number; listed: boolean; open: number }
  >
  signedIn: number[]
  submissions: unknown[]
  tasks: unknown[]
}

/** What `historical-import/archive.ts` prints. */
interface ArchiveReport {
  avatar: string
  correction: string
  events: string[]
  ids: Record<string, number>
  people: string
  topic: string[]
}
interface ArchiveSeen {
  answer: number
  file: number | string
  followers: string
  poll: number
  profile: boolean[]
  replies: boolean
  views: string
}
/** What `historical-import/archive-app.ts` prints. */
interface ArchiveAppReport {
  fetched: string[]
  finished: {
    documents: string[]
    events: string[]
    failed: unknown[]
    reputations: number[][]
    told: unknown[]
  }
  ids: Record<string, number>
  live: { events: string[]; failed: unknown[]; told: [string, number[]][] }
  seen: Record<'fan' | 'guest' | 'stranger', ArchiveSeen>
  topic: Record<'createdAt' | 'publishedAt' | 'updatedAt', string> & {
    version: number
  }
  views: number[]
}

let root: string
let api: string

const write = (path: string, content: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), content)
}

/** Links what `folder` depends on, unless the consumer has it already. */
const linkDependencies = (folder: string) => {
  for (const name of globSync('{*,@*/*}', { cwd: folder })) {
    if (name.startsWith('@vitnode') || /^@[^/]+$/.test(name)) continue
    const to = join(root, 'node_modules', name)
    if (existsSync(to)) continue
    mkdirSync(dirname(to), { recursive: true })
    symlinkSync(realpathSync(join(folder, name)), to, 'junction')
  }
}

const install = () => {
  const tarballs = join(root, 'tarballs')
  for (const [name, path] of Object.entries(PACKAGES)) {
    execFileSync(
      'bun',
      ['pm', 'pack', '--ignore-scripts', '--destination', tarballs],
      { cwd: join(repository, path), stdio: 'pipe' },
    )
    const [tarball] = readdirSync(tarballs)
    const to = join(root, 'node_modules', name)
    mkdirSync(to, { recursive: true })
    execFileSync('tar', [
      '-xzf',
      join(tarballs, tarball),
      '-C',
      to,
      '--strip-components=1',
    ])
    rmSync(join(tarballs, tarball))
    linkDependencies(join(repository, path, 'node_modules'))
  }
}

/** Every titled code block of the guide, at the path in its title. */
const writeGuide = () => {
  const blocks = readFileSync(GUIDE, 'utf8').matchAll(
    /^```ts title="([^"]+)"\n([\s\S]*?)^```$/gm,
  )
  for (const [, path, code] of blocks) write(path, code)
}

const run = (
  file: string,
  args: string[] = [],
  { cwd = api }: { cwd?: string } = {},
) => {
  const { status, stderr, stdout } = spawnSync(
    process.execPath,
    [file, ...args],
    {
      cwd,
      encoding: 'utf8',
      env: {
        CRON_SECRET: 'a-secret-only-this-consumer-knows',
        NODE_ENV: 'production',
        PATH: process.env.PATH,
      },
      timeout: 60_000,
    },
  )

  return { lines: stdout.trim().split('\n'), status, stderr }
}

/** With tsx, as the guide says for pnpm and npm. */
const runGuide = () => run('--import', ['tsx', 'src/import-archive.ts'])

const lastJson = ({ lines, stderr }: ReturnType<typeof run>): unknown => {
  try {
    return JSON.parse(lines.at(-1) ?? '')
  } catch {
    throw new Error(`${lines.join('\n')}\n${stderr}`)
  }
}

before(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'vitnode-consumer-')))
  api = join(root, 'apps/api')
  install()
  writeGuide()
  write('package.json', JSON.stringify({ private: true, type: 'module' }))
  write('apps/api/package.json', JSON.stringify({ type: 'module' }))
  write(
    'apps/api/tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        allowImportingTsExtensions: true,
        noEmit: true,
        types: ['node'],
      },
      extends: '@vitnode/config/tsconfig',
      include: ['src'],
    }),
  )
  cpSync(join(import.meta.dirname, 'historical-import'), join(api, 'src'), {
    recursive: true,
  })
  cpSync(
    join(repository, 'packages/api/src/tests/memory-db.ts'),
    join(api, 'src/memory-db.ts'),
  )
  // The plugin of the guide, laid out as `create-vitnode-app` does.
  const template = join(
    repository,
    'packages/create-vitnode-app/copy-of-vitnode-plugin/root',
  )
  for (const name of ['tsconfig.json', 'tsconfig.build.json']) {
    cpSync(join(template, name), join(root, 'plugins/archive', name))
  }
  write(
    'plugins/archive/package.json',
    JSON.stringify({
      exports: {
        './*': {
          default: './dist/src/*.js',
          import: './dist/src/*.js',
          types: './dist/src/*.d.ts',
        },
      },
      name: 'archive',
      type: 'module',
      version: '0.1.0',
    }),
  )
  symlinkSync(
    join(root, 'plugins/archive'),
    join(root, 'node_modules/archive'),
    'junction',
  )
})

after(() => {
  rmSync(root, { force: true, recursive: true })
})

describe('an app that imports old discussions', () => {
  it('builds and type-checks against the packed packages', () => {
    const build = run(
      join(root, 'node_modules/@vitnode/api/cli.mjs'),
      ['build'],
      { cwd: join(root, 'plugins/archive') },
    )
    assert.equal(build.status, 0, build.lines.join('\n') + build.stderr)

    const check = spawnSync(
      join(demo, 'node_modules/.bin/tsc'),
      ['--project', 'tsconfig.json'],
      { cwd: api, encoding: 'utf8' },
    )
    assert.equal(check.status, 0, check.stdout)
  })

  it('runs the script of the guide as it is printed', () => {
    const first = runGuide()
    assert.deepEqual(
      first.lines,
      ['topic:12 imported', '{ open: 1, problems: [] }'],
      first.stderr,
    )

    // Nobody ran the app in between, so the work is still open.
    assert.deepEqual(runGuide().lines, [
      'topic:12 known',
      '{ open: 1, problems: [] }',
    ])
  })

  describe('whose script died right after the commit', () => {
    let ids: Ids
    let app: AppReport

    before(() => {
      const died = run('src/pilot.ts', ['die'])
      assert.equal(died.status, 9, died.stderr)
      ids = lastJson(died) as Ids
      app = lastJson(
        run('src/app.ts', [ids.topicId, ids.replyId, ids.fileId].map(String)),
      ) as AppReport
    })

    it('has the rest done by the app, without telling anybody', () => {
      assert.deepEqual(
        app.before.tasks.map(({ status }) => status),
        ['pending', 'pending'],
      )
      // A wrong secret runs nothing.
      assert.deepEqual(app.ticks, [403, 200])
      assert.deepEqual(
        app.finished.tasks
          .filter(({ name }) => name === 'content-historical-maintenance')
          .map(({ lastError, status }) => [status, lastError]),
        [
          ['completed', null],
          ['completed', null],
          ['completed', null],
        ],
      )
      assert.deepEqual(
        app.finished.documents
          .map(({ isPublic, itemType, title }) =>
            [itemType, title, isPublic].join(' '),
          )
          .sort(),
        [
          'forum.comment Meeting of 2014 true',
          'forum.comment Meeting of 2014 true',
          'forum.comment Which tent for autumn? true',
          'forum.topic Meeting of 2014 true',
          'forum.topic Which tent for autumn? true',
        ],
      )
      assert.deepEqual(
        [app.before.stats, app.cached, app.finished.stats].map(({ items }) =>
          items.map(({ commentCount }) => commentCount),
        ),
        [[1], [1], [2]],
      )

      assert.deepEqual(app.finished.mentions, [
        { notified: false, userId: MENTIONED },
      ])
      assert.deepEqual(app.finished.events, [])
      assert.equal(app.finished.notifications, 0)
      assert.deepEqual(app.fetched, [])
    })

    it('shows the file of another member only to who may download it', () => {
      const { author, guest, keeper, reader } = app.access

      assert.deepEqual([guest.download, guest.replies.edges], [404, []])
      for (const { download, file, replies } of [author, reader]) {
        assert.deepEqual([download, file], [403, null])
        assert.deepEqual(replies.edges[0].body.content[1].attrs, {
          fileId: null,
          mimeType: null,
          name: null,
          restricted: true,
          size: null,
          src: null,
        })
      }
      assert.deepEqual([keeper.download, keeper.file], [200, 'minutes of 2014'])
      const [reply] = keeper.replies.edges
      const { src, ...file } = reply.body.content[1].attrs
      assert.deepEqual(file, {
        fileId: ids.fileId,
        mimeType: 'text/plain',
        name: 'minutes.txt',
        size: 15,
      })
      assert.match(
        String(src),
        new RegExp(`/comments/${ids.replyId}/files/${ids.fileId}$`),
      )
      assert.deepEqual(
        [reply.author, reply.authorAttribution, reply.createdAt],
        [null, { name: 'Kasia', type: 'guest' }, '2014-06-02T08:00:00.000Z'],
      )
    })

    it('lets no request date a record, and treats the next edit as one', () => {
      const today = new Date().toISOString().slice(0, 4)
      const old = '2014-06-01T12:30:00.000Z'

      assert.deepEqual(
        app.forged.map(({ status }) => status),
        [400, 400],
      )
      // The same values without a date are an ordinary topic.
      assert.equal(app.created.status, 201, app.created.body)
      assert.match(app.created.body, new RegExp(`"publishedAt":"${today}`))

      assert.equal(app.edit.status, 200, app.edit.body)
      const { createdAt, publishedAt, title, updatedAt } = app.topic
      assert.deepEqual(
        [title, createdAt, publishedAt, updatedAt.slice(0, 4)],
        ['Meeting of 2014, with notes', old, old, today],
      )
      assert.ok(app.events.includes('content.forum.topic.updated'))
    })

    it('finds the work done and writes nothing twice when it runs again', () => {
      assert.deepEqual(lastJson(run('src/pilot.ts')), {
        status: 'known',
        task: 'completed',
      })
      assert.deepEqual(runGuide().lines, [
        'topic:12 known',
        '{ open: 0, problems: [] }',
      ])
    })
  })
})

describe('an app that imports members and a private forum', () => {
  let report: MembersReport
  let app: MembersAppReport

  before(() => {
    // A database of its own.
    const cwd = join(root, 'members')
    mkdirSync(cwd)
    const runHere = (file: string, args: unknown[] = []) =>
      lastJson(run(join(api, 'src', file), args.map(String), { cwd }))
    report = runHere('members.ts') as MembersReport
    const { forumId, members } = report.stored
    app = runHere('members-app.ts', [
      forumId,
      members.active,
      members.held,
      members.restricted,
    ]) as MembersAppReport
  })

  it('leaves nothing behind when its last step fails', () => {
    assert.match(report.failure, /The last step failed/)
    for (const [table, rows] of Object.entries(report.left)) {
      assert.equal(rows, report.before[table] ?? 0, table)
    }
  })

  it('goes on after a refusal, and tells nobody', () => {
    assert.deepEqual(report.stored.refused, [
      ['email_taken', [report.stored.members.active]],
      'conflict',
      ['unknownRole', [999]],
    ])
    assert.deepEqual(report.events, [])
  })

  it('lets members sign in with their old password or connection', () => {
    const { active } = report.stored.members

    assert.deepEqual(app.signedIn, [403, 201, 201])
    // bcrypt, scrypt after the right password, and still bcrypt on hold.
    assert.deepEqual(app.hashes, ['$2y$10$', 'scrypt$', '$2y$10$'])
    assert.deepEqual(app.provider[0], [200, JSON.stringify({ id: active })])
    assert.deepEqual(app.fetched, [])
  })

  it('keeps an account on hold out, and one mailbox to one member', () => {
    const hold = [403, JSON.stringify({ error: 'account_on_hold' })]

    assert.deepEqual([app.held, app.provider[1]], [hold, hold])
    assert.equal(app.alias[0], 409, app.alias[1])
  })

  it('shows the forum to its role only, and holds new topics back', () => {
    const { forumId, members } = report.stored
    const { archivist, restricted, ...others } = app.seen

    for (const [who, answers] of Object.entries(others)) {
      assert.deepEqual(
        [answers.listed, answers.detail],
        [false, 404],
        `${who} sees it`,
      )
      assert.ok(answers.create >= 400, `${who} writes in it`)
    }
    assert.deepEqual([archivist.listed, archivist.detail], [true, 200])
    assert.deepEqual([restricted.listed, restricted.detail], [true, 200])
    assert.deepEqual([restricted.create, restricted.open], [403, 403])
    assert.deepEqual(app.submissions, [[members.active, forumId, 'pending']])
    assert.ok(app.events.includes('content.approval.submitted'))
    assert.deepEqual(app.tasks, [['completed', null]])
  })
})

describe('an app that imports a whole community', () => {
  let failed: ArchiveReport & {
    before: Record<string, number>
    failure: string
    left: Record<string, number>
  }
  let died: ReturnType<typeof run>
  let again: ArchiveReport
  let app: ArchiveAppReport

  before(() => {
    const cwd = join(root, 'archive')
    mkdirSync(cwd)
    const importArchive = (...args: string[]) =>
      run(join(api, 'src/archive.ts'), args, { cwd })
    failed = lastJson(importArchive('fail')) as typeof failed
    died = importArchive('die')
    again = lastJson(importArchive()) as ArchiveReport
    app = lastJson(
      run(join(api, 'src/archive-app.ts'), [JSON.stringify(again.ids)], {
        cwd,
      }),
    ) as ArchiveAppReport
  })

  it('leaves none of it behind when the last step fails', () => {
    assert.match(failed.failure, /The last step failed/)
    for (const [table, rows] of Object.entries(failed.left)) {
      assert.equal(rows, failed.before[table] ?? 0, table)
    }
  })

  it('knows all of it after a crash, and can still correct it', () => {
    assert.equal(died.status, 9, died.stderr)
    assert.equal(again.people, 'known')
    assert.equal(again.avatar, 'already_linked')
    assert.deepEqual(again.topic, [
      // Pin, answer, poll and votes.
      ...Array.from({ length: 4 }, () => 'unchanged'),
      // Reactions.
      ...Array.from({ length: 3 }, () => 'known'),
      // Follows, and views.
      ...Array.from({ length: 4 }, () => 'unchanged'),
    ])
    assert.equal(again.correction, 'applied')
    assert.deepEqual(again.events, [])
  })

  it('has the rest done by the app, without telling anybody', () => {
    const { documents, events, reputations, told, ...finished } = app.finished

    assert.deepEqual([events, told, finished.failed], [[], [], []])
    // `like` and `love`, once, and nothing for their own.
    assert.deepEqual(reputations, [
      [0, 0, 0],
      [6, 0, 0],
    ])
    assert.match(String(documents), /See \/forum\/topic\/2/)
    assert.deepEqual(app.fetched, [])
  })

  it('shows it to those who may see it, as it was', () => {
    const { fan, guest, stranger } = app.seen
    const views = 48_210

    for (const reader of [guest, stranger]) {
      assert.deepEqual(
        [reader.answer, reader.file, reader.replies],
        [404, 404, false],
      )
      assert.doesNotMatch(reader.followers, /Old helper/)
      assert.doesNotMatch(reader.views, /48210/)
      // Public, unlike the one that only its owner sees.
      assert.deepEqual(reader.profile, [true, false])
    }
    assert.deepEqual(
      [fan.answer, fan.file, fan.poll, fan.replies],
      [200, 'map of 2014', 200, true],
    )
    assert.match(fan.followers, /Old helper/)
    assert.match(fan.views, new RegExp(String(views)))
    assert.deepEqual(app.views, [views + 1])

    const { createdAt, publishedAt, updatedAt, version } = app.topic
    assert.deepEqual(
      [createdAt, publishedAt, updatedAt, version],
      [
        '2014-06-01T12:30:00.123Z',
        '2014-06-01T12:30:00.123Z',
        '2014-06-03T18:15:00.789Z',
        2,
      ],
    )
  })

  it('announces what members do next, to those who follow', () => {
    const { events, failed: open, told } = app.live
    const [starter, helper, fan] = ['starter', 'helper', 'fan'].map(
      (name) => app.ids[`member:${name}`],
    )

    assert.deepEqual(open, [])
    for (const name of ['comment', 'topic']) {
      const event = `content.forum.${name}.created`
      assert.ok(events.includes(event), `${event}: ${String(events)}`)
    }
    // As the topic's author or through the three follows, each once.
    assert.deepEqual(
      told.map(([type, members]) => `${type} ${String(members)}`).sort(),
      [
        `forum.comment_reply ${starter}`,
        `forum.comment_reply ${helper}`,
        `forum.forum_topic ${fan}`,
        `forum.member_topic ${helper}`,
      ],
    )
  })
})
