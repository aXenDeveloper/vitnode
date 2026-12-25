// The same app later, in another process: it does what the import left, shows
// the result to different people, and then members go on as usual.
import { incrementContentViews } from '@vitnode/api/content/server'
import { core_content_views } from '@vitnode/api/database/content-views'
import { core_notification_events } from '@vitnode/api/database/notifications'
import { core_queue } from '@vitnode/api/database/queue'
import { core_search_index } from '@vitnode/api/database/search'
import { core_users } from '@vitnode/api/database/users'
import { withServerContext } from '@vitnode/api/server-context'
import { topicContent } from '@vitnode/forum/database/topics'

import { fetched, request, signIn } from './client.ts'
import { events, rowsOf, USER, vitNodeApiConfig } from './vitnode.api.config.ts'

const ids = JSON.parse(process.argv[2]) as Record<string, number>
const topicId = ids['topic:1']
const replyId = ids['reply:1']
const [starter, helper, fan] = ['starter', 'helper', 'fan'].map(
  (name) => ids[`member:${name}`],
)
const readers = {
  fan: await signIn(fan),
  guest: '',
  starter: await signIn(starter),
  stranger: await signIn(USER.READER),
}
const forum = '/@vitnode/forum'
const topics = `${forum}/content/topics`
const comments = `${forum}/content/comments`
const topicRow = () =>
  rowsOf(topicContent.table).find(({ id }) => id === topicId)
const reputations = () =>
  [starter, helper, fan].map(
    (id) => rowsOf(core_users).find((row) => row.id === id)?.reputation,
  )

const cron = async () =>
  await request('/@vitnode/core/cron', '', {
    headers: { authorization: `Bearer ${process.env.CRON_SECRET ?? ''}` },
    method: 'POST',
  })
/** The fan-out to inboxes reads array slices, which this database can't. */
const failed = () =>
  rowsOf(core_queue)
    .filter(
      ({ name, status }) =>
        status !== 'completed' && name !== 'notifications-fanout',
    )
    .map(({ lastError, name, status }) => [name, status, lastError])
const told = () =>
  rowsOf(core_notification_events)
    .filter(({ recipientIds }) => (recipientIds as number[]).length > 0)
    .map(({ recipientIds, type }) => [type, recipientIds])

const before = reputations()
await cron()
const finished = {
  documents: rowsOf(core_search_index)
    .filter(
      ({ itemId, itemType }) =>
        `${itemType}` === 'forum.topic' && itemId === String(topicId),
    )
    .map(({ content }) => content),
  events: [...events],
  failed: failed(),
  reputations: [before, reputations()],
  told: told(),
}

const seen: Record<string, unknown> = {}
for (const [who, cookie] of Object.entries(readers)) {
  const status = async (path: string) => (await request(path, cookie)).status
  const text = async (path: string) =>
    await (await request(path, cookie)).text()
  const file = await request(`${comments}/${replyId}/files/${ids.file}`, cookie)
  seen[who] = {
    answer: await status(`${forum}/forum/topics/${topicId}/solution`),
    file: file.ok ? await file.text() : file.status,
    followers: await text(`${topics}/${topicId}/followers`),
    poll: await status(`${forum}/forum/topics/${topicId}/poll/viewer`),
    profile: [
      await text(`/@vitnode/core/users/profile-fields/${starter}`),
      await text(`/@vitnode/core/users/profile-fields/${fan}`),
    ].map((fields) => fields.includes('Dome')),
    replies: (await text(`${comments}?topic=${topicId}`)).includes(
      'Take a map',
    ),
    views: await text(
      `/@vitnode/core/content/views?contentTypeId=forum.topic&ids=${topicId}`,
    ),
  }
}

/** Members go on as usual. */
const send = async (cookie: string, path: string, body: unknown) => {
  const response = await request(path, cookie, {
    body: JSON.stringify(body),
    method: 'POST',
  })
  if (!response.ok) throw new Error(`${path}: ${await response.text()}`)
}
const day = (text: string) => ({
  content: [{ content: [{ text, type: 'text' }], type: 'paragraph' }],
  type: 'doc',
})
const quiet = events.length
await send(readers.fan, comments, {
  values: { body: day('And in winter?'), parent: null, topic: topicId },
})
await send(readers.starter, topics, {
  values: {
    body: day('Written today'),
    forum: ids['forum:1'],
    title: 'Which stove?',
  },
})
// What the page's beacon counts. Its place in search needs a real database.
await withServerContext(vitNodeApiConfig, async (c) => {
  await incrementContentViews(c.get('db'), {
    contentTypeId: 'forum.topic',
    itemId: topicId,
  })
})
await cron()

process.stdout.write(
  JSON.stringify({
    fetched,
    finished,
    ids,
    live: { events: events.slice(quiet), failed: failed(), told: told() },
    seen,
    topic: topicRow(),
    views: rowsOf(core_content_views).map(({ count }) => count),
  }),
)
