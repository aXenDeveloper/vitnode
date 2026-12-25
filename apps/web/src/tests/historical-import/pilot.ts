// One old topic and a guest's reply, written with public package exports only.
// `die`: the process ends right after the commit, before it can note anything.
import {
  bindContentAttachment,
  CONTENT_SYSTEM_ACTOR,
  contentHistoricalMaintenanceTasks,
  dispatchContentHistoricalMaintenance,
  findContentModel,
  resolveContentAttachmentNode,
  setContentHistoricalAttribution,
} from '@vitnode/api/content/server'
import { withServerContext } from '@vitnode/api/server-context'
import { commentContent } from '@vitnode/forum/database/comments'
import { topicContent } from '@vitnode/forum/database/topics'
import { camelCase } from 'drizzle-orm/pg-core'

import { FORUM, USER, vitNodeApiConfig } from './vitnode.api.config.ts'

const pilot_records = camelCase.table('pilot_records', (t) => ({
  key: t.varchar({ length: 100 }).primaryKey(),
  targetId: t.integer(),
  taskId: t.integer(),
}))

const at = (iso: string) => ({
  createdAt: new Date(iso),
  publishedAt: new Date(iso),
})
const text = (value: string) => ({ text: value, type: 'text' as const })

const print = (value: unknown) => {
  process.stdout.write(`${JSON.stringify(value)}\n`)
}

const result = await withServerContext(vitNodeApiConfig, async (c) => {
  const db = c.get('db')
  const [known] = await db.select().from(pilot_records)
  if (known?.taskId) {
    const [task] = await contentHistoricalMaintenanceTasks(c, [known.taskId])

    return { status: 'known', task: task?.status }
  }

  const pluginId = findContentModel(
    c.get('core').contentModels,
    topicContent.definition.id,
  )?.pluginId
  if (!pluginId) throw new Error('The forum is not installed.')
  const topics = topicContent.editorialService?.(c, { pluginId })
  const comments = commentContent.editorialService?.(c, { pluginId })
  if (!topics || !comments) throw new Error('No editorial service.')

  const { id: fileId } = await c.get('storage').upload({
    file: new File(['minutes of 2014'], 'minutes.txt', { type: 'text/plain' }),
    folder: 'archive',
    keepFormat: true,
    userId: USER.UPLOADER,
    visibility: 'private',
  })
  const stored = await db.transaction(async (tx) => {
    const actor = CONTENT_SYSTEM_ACTOR
    const topic = await topics.createHistorical(
      {
        author: USER.AUTHOR,
        body: {
          content: [{ content: [text('Notes, please')], type: 'paragraph' }],
          type: 'doc',
        },
        forum: FORUM,
        title: 'Meeting of 2014',
      },
      { actor, state: at('2014-06-01T12:30:00Z'), tx },
    )
    const file = await resolveContentAttachmentNode(c, tx, fileId)
    if (file.status === 'refused') throw new Error(file.code)
    const reply = await comments.createHistorical(
      {
        body: {
          content: [
            {
              content: [
                text('Here they are '),
                {
                  attrs: {
                    id: USER.READER,
                    label: 'User 5',
                    nameCode: 'user-5',
                  },
                  type: 'mention',
                },
              ],
              type: 'paragraph',
            },
            file.node,
          ],
          type: 'doc',
        },
        topic: topic.row.id,
      },
      { actor, state: at('2014-06-02T08:00:00Z'), tx },
    )
    const target = {
      contentTypeId: reply.maintenance.contentTypeId,
      itemId: reply.row.id,
    }
    const named = await setContentHistoricalAttribution(
      c,
      tx,
      { ...target, field: 'author' },
      { name: 'Kasia', type: 'guest' },
    )
    const bound = await bindContentAttachment(
      c,
      tx,
      { ...target, field: 'body' },
      fileId,
    )
    if (named.status === 'conflict' || bound.status === 'conflict') {
      throw new Error('Somebody else has changed the reply.')
    }
    const [task] = await dispatchContentHistoricalMaintenance(
      c,
      [topic.maintenance, reply.maintenance],
      { tx },
    )
    await tx.insert(pilot_records).values({
      key: 'topic:1',
      targetId: topic.row.id,
      taskId: task.taskId,
    })

    return { fileId, replyId: reply.row.id, topicId: topic.row.id }
  })
  print(stored)
  if (process.argv[2] === 'die') process.exit(9)

  return { status: 'imported' }
})
print(result)
