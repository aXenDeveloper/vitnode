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
const web = join(import.meta.dirname, '..', '..')
const repository = join(web, '..', '..')
const GUIDE = join(web, 'content/docs/content-engine/historical-content.mdx')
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
      join(web, 'node_modules/.bin/tsc'),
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
