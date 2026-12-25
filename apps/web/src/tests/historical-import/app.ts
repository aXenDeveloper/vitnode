// The host's app: the same config behind HTTP, without a listener. Reads what
// the import stored as different people, runs its queue and edits the topic.
import { OpenAPIHono } from '@hono/zod-openapi'
import { VitNodeAPI } from '@vitnode/api/config'
import {
  CONTENT_SYSTEM_ACTOR,
  dispatchContentHistoricalMaintenance,
} from '@vitnode/api/content/server'
import { core_mentions } from '@vitnode/api/database/mentions'
import { core_notification_events } from '@vitnode/api/database/notifications'
import { core_queue } from '@vitnode/api/database/queue'
import { core_search_index } from '@vitnode/api/database/search'
import { SessionModel } from '@vitnode/api/models/session'
import { withServerContext } from '@vitnode/api/server-context'
import { commentContent } from '@vitnode/forum/database/comments'
import { topicContent } from '@vitnode/forum/database/topics'

import {
  events,
  FORUM,
  rowsOf,
  USER,
  vitNodeApiConfig,
} from './vitnode.api.config.ts'

const [topicId, replyId, fileId] = process.argv.slice(2).map(Number)

// Nothing here may reach the network.
const fetched: string[] = []
const refuse = async (input: Request | string | URL): Promise<Response> => {
  fetched.push(input instanceof Request ? input.url : input.toString())

  return await Promise.reject(new Error('No network in this test.'))
}
globalThis.fetch = Object.assign(refuse, { preconnect: () => undefined })

const app = new OpenAPIHono().basePath('/api')
VitNodeAPI({ app, vitNodeApiConfig })
// Signing in, without a password: a real session behind a real cookie.
app.get('/test/sign-in/:id', async (c) => {
  await new SessionModel(c as never).createSessionByUserId(
    Number(c.req.param('id')),
  )

  return c.body(null, 204)
})

const ORIGIN = 'http://localhost:3000'
const request = async (path: string, cookie = '', init: RequestInit = {}) =>
  await app.request(`${ORIGIN}/api${path}`, {
    ...init,
    headers: {
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      cookie,
      origin: ORIGIN,
      ...init.headers,
    },
  })
const signIn = async (id: number) =>
  (await request(`/test/sign-in/${id}`)).headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ')

const forum = '/@vitnode/forum'
const comments = `${forum}/content/comments`
const readers = {
  author: await signIn(USER.AUTHOR),
  guest: '',
  keeper: await signIn(USER.KEEPER),
  reader: await signIn(USER.READER),
}

const json = async (response: Response): Promise<unknown> =>
  response.ok ? await response.json() : response.status
const access: Record<string, unknown> = {}
for (const [who, cookie] of Object.entries(readers)) {
  const file = await request(`${comments}/${replyId}/files/${fileId}`, cookie)
  access[who] = {
    download: file.status,
    file: file.ok ? await file.text() : null,
    replies: await json(await request(`${comments}?topic=${topicId}`, cookie)),
  }
}
const stats = async () =>
  await json(
    await request(`${forum}/forum/stats/topics?ids=${topicId}`, readers.reader),
  )
const tasks = () =>
  rowsOf(core_queue).map(({ lastError, name, status }) => ({
    lastError,
    name,
    status,
  }))
const cron = async (secret: string) =>
  (
    await request('/@vitnode/core/cron', '', {
      headers: { authorization: `Bearer ${secret}` },
      method: 'POST',
    })
  ).status

const paragraph = (text: string) => ({
  content: [{ content: [{ text, type: 'text' as const }], type: 'paragraph' }],
  type: 'doc' as const,
})

const before = { stats: await stats(), tasks: tasks() }
// One more reply arrives after the forum has cached its counts.
await withServerContext(vitNodeApiConfig, async (c) => {
  await c.get('db').transaction(async (tx) => {
    const date = new Date('2014-06-03T09:00:00Z')
    const reply = await commentContent
      .editorialService?.(c, { pluginId: '@vitnode/forum' })
      .createHistorical(
        { author: USER.READER, body: paragraph('Thanks'), topic: topicId },
        {
          actor: CONTENT_SYSTEM_ACTOR,
          state: { createdAt: date, publishedAt: date },
          tx,
        },
      )
    if (!reply) throw new Error('No editorial service.')
    await dispatchContentHistoricalMaintenance(c, [reply.maintenance], { tx })
  })
})
const cached = await stats()
const ticks = [await cron('wrong'), await cron(process.env.CRON_SECRET ?? '')]
const finished = {
  documents: rowsOf(core_search_index).map(({ isPublic, itemType, title }) => ({
    isPublic,
    itemType,
    title,
  })),
  events: [...events],
  mentions: rowsOf(core_mentions).map(({ notified, userId }) => ({
    notified,
    userId,
  })),
  notifications: rowsOf(core_notification_events).length,
  stats: await stats(),
  tasks: tasks(),
}

const write = async (
  path: string,
  method: string,
  cookie: string,
  body: unknown,
) => {
  const response = await request(path, cookie, {
    body: JSON.stringify(body),
    method,
  })

  return { body: await response.text(), status: response.status }
}
const topics = `${forum}/content/topics`
const values = {
  body: paragraph('Written today'),
  forum: FORUM,
  title: 'Written today',
}
const createdAt = '2010-01-01T00:00:00.000Z'
const forged = [
  await write(topics, 'POST', readers.author, {
    values: { ...values, createdAt },
  }),
  await write(topics, 'POST', readers.author, {
    state: { createdAt, publishedAt: createdAt },
    values,
  }),
]
const created = await write(topics, 'POST', readers.author, { values })
const edit = await write(`${topics}/${topicId}`, 'PATCH', readers.author, {
  expectedVersion: 1,
  values: { title: 'Meeting of 2014, with notes' },
})

process.stdout.write(
  JSON.stringify({
    access,
    before,
    cached,
    created,
    edit,
    events: events.slice(finished.events.length),
    fetched,
    finished,
    forged,
    ticks,
    topic: rowsOf(topicContent.table).find(({ id }) => id === topicId),
  }),
)
