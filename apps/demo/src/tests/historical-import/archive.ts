// What one old community brings along, all of it at once and with public
// package exports only: a role, members with their connection, hold, picture and
// profile answer, a private forum, and a topic with everything on it.
// `fail`: the last step throws. `die`: the process ends right after a commit.
import {
  bindContentAttachment,
  CONTENT_SYSTEM_ACTOR,
  type ContentDatabase,
  type ContentHistoricalMaintenance,
  createContentContainerService,
  dispatchContentHistoricalMaintenance,
  insertHistoricalViews,
  resolveContentAttachmentNode,
} from '@vitnode/api/content/server'
import { insertAccountHold } from '@vitnode/api/lib/account-holds/holds'
import { insertImportedProfileField } from '@vitnode/api/lib/profile-fields/import-field.server'
import { narrowerProfileFieldAudience } from '@vitnode/api/lib/profile-fields/policy'
import {
  insertMissingProfileAnswers,
  readProfileFieldDefinitions,
} from '@vitnode/api/lib/profile-fields/service.server'
import { planProfileFieldWrite } from '@vitnode/api/lib/profile-fields/write'
import {
  dispatchHistoricalReputationRecount,
  insertHistoricalReactions,
} from '@vitnode/api/lib/reactions/historical'
import {
  USER_IMAGE_FOLDERS,
  USER_IMAGE_MIME_TYPES,
} from '@vitnode/api/lib/user-images'
import {
  type ImportedContentFollow,
  insertImportedContentFollow,
  insertImportedMemberFollow,
} from '@vitnode/api/models/follow/import-follow'
import { insertImportedRole } from '@vitnode/api/models/role/import-role'
import { linkImportedIdentity } from '@vitnode/api/models/sso/import-identity'
import { findStoredFile } from '@vitnode/api/models/storage/stored-files'
import { insertImportedAccount } from '@vitnode/api/models/user/import-account'
import {
  attachHistoricalUserImage,
  checkHistoricalUserImage,
} from '@vitnode/api/models/user/import-image'
import {
  type ServerContext,
  withServerContext,
} from '@vitnode/api/server-context'
import { insertHistoricalBallots } from '@vitnode/forum/api/history/ballots'
import { insertHistoricalPin } from '@vitnode/forum/api/history/pins'
import { insertHistoricalPoll } from '@vitnode/forum/api/history/polls'
import { insertHistoricalSolution } from '@vitnode/forum/api/history/solutions'
import { forumContainers } from '@vitnode/forum/content/forums'
import { commentContent } from '@vitnode/forum/database/comments'
import { topicContent } from '@vitnode/forum/database/topics'
import { eq } from 'drizzle-orm'
import { camelCase } from 'drizzle-orm/pg-core'

import {
  events,
  ROLE,
  tableCounts,
  TAGS_MAX,
  vitNodeApiConfig,
} from './vitnode.api.config.ts'

const [mode] = process.argv.slice(2)
const actor = CONTENT_SYSTEM_ACTOR
const pluginId = '@vitnode/forum'
const TOPIC = 'forum.topic'
const at = (iso: string) => new Date(iso)
const JOINED = at('2011-03-05T18:20:31.457Z')
const WRITTEN = at('2014-06-01T12:30:00.123Z')
const ANSWERED = at('2014-06-02T08:00:00.456Z')
const DECIDED = at('2014-06-03T18:15:00.789Z')

/** The host's own map: one row per source record, claimed by its key. */
const archive = camelCase.table('archive_records', (t) => ({
  key: t.varchar({ length: 100 }).primaryKey(),
  revisionId: t.integer(),
  targetId: t.integer().notNull(),
}))
const note = async (
  tx: ContentDatabase,
  key: string,
  targetId: number,
  revisionId: null | number = null,
): Promise<boolean> =>
  (
    await tx
      .insert(archive)
      .values({ key, revisionId, targetId })
      .onConflictDoNothing()
      .returning({ key: archive.key })
  ).length === 1
const mapped = async (db: ContentDatabase, key: string) =>
  (await db.select().from(archive).where(eq(archive.key, key))).at(0)
const idOf = async (db: ContentDatabase, key: string): Promise<number> => {
  const row = await mapped(db, key)
  if (!row) throw new Error(`${key} is not imported.`)

  return row.targetId
}

const paragraph = (text: string) => ({
  content: [{ text, type: 'text' as const }],
  type: 'paragraph' as const,
})
const topicsOf = (c: ServerContext) => {
  const service = topicContent.editorialService?.(c, { pluginId })
  if (!service) throw new Error('No editorial service.')

  return service
}

/** The people, and the forum they talk in. */
const importPeople = async (c: ServerContext) => {
  if (await mapped(c.get('db'), 'forum:1')) return 'known'
  const after = await c.get('db').transaction(async (tx) => {
    const role = await insertImportedRole(c, tx, {
      name: [{ languageCode: 'en', value: 'Campers' }],
      settings: {
        allowReact: true,
        allowUploadFiles: false,
        editOwnContentMinutes: null,
        maxReactionsPerItem: 1,
        reactionsPerDay: null,
      },
    })
    const field = await insertImportedProfileField(c, tx, {
      audience: 'public',
      categoryId: 1,
      editableBy: 'member',
      key: 'tent',
      label: [{ languageCode: 'en', value: 'Tent' }],
      required: false,
      roleIds: [role.roleId],
      settings: {
        options: [
          {
            archived: false,
            label: [{ languageCode: 'en', value: 'Dome' }],
            sourceId: '7',
          },
        ],
      },
      status: 'active',
      type: 'select',
    })
    await note(tx, 'field:1', field.fieldId)

    const after = [role.afterCommit]
    for (const [index, name] of ['starter', 'helper', 'fan'].entries()) {
      const { afterCommit, userId } = await insertImportedAccount(c, tx, {
        createdAt: JOINED,
        email: `${name}@example.org`,
        emailVerified: true,
        hashedPassword: null,
        name: `Old ${name}`,
        roleId: ROLE.MEMBER,
        secondaryRoleIds: [role.roleId],
      })
      after.push(afterCommit)
      await linkImportedIdentity(c, tx, {
        providerAccountId: `7656119800000001${index}`,
        providerId: 'steam',
        userId,
      })
      await note(tx, `member:${name}`, userId)
      if (name === 'helper') {
        await insertAccountHold(tx, {
          actor: { type: 'system' },
          reason: 'identity_review',
          userId,
        })
      }
      const planned = planProfileFieldWrite({
        canRead: () => true,
        canWrite: ({ id }) => id === field.fieldId,
        definitions: await readProfileFieldDefinitions(tx),
        isRequired: () => false,
        stored: new Map(),
        write: { values: { [field.fieldId]: field.options[0].optionId } },
        writer: 'staff',
      })
      if (!planned.ok) throw new Error('The answer was refused.')
      await insertMissingProfileAnswers(tx, userId, {
        upserts: planned.plan.upserts.map((answer) => ({
          ...answer,
          audience: narrowerProfileFieldAudience(
            answer.audience,
            name === 'fan' ? 'owner' : 'public',
          ),
        })),
      })
    }

    const only = { mode: 'roles' as const, roleIds: [role.roleId] }
    const forum = await createContentContainerService(c, {
      definition: forumContainers,
      pluginId,
    }).createIn(
      tx,
      {
        metadata: { solutions: 'enabled' },
        name: 'Camping',
        parentId: null,
        slug: 'camping',
      },
      {
        access: {
          comment: only,
          create: only,
          downloadAttachments: only,
          read: only,
          view: only,
        },
        actor,
      },
    )
    await dispatchContentHistoricalMaintenance(c, [forum.maintenance], { tx })
    await note(tx, 'forum:1', forum.record.id)

    return after
  })
  for (const done of after) done()

  return 'imported'
}

/** 1 pixel. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)

/** Uploads what is missing. An upload whose answer got lost is found again. */
const importAvatar = async (c: ServerContext) => {
  const userId = await idOf(c.get('db'), 'member:starter')
  const marker = { key: 'archiveAvatar', value: 'transfer-avatar-1' }
  const folder = USER_IMAGE_FOLDERS.avatar
  const found = await findStoredFile(c, {
    find: { marker },
    folder,
    userId,
    visibility: 'public',
  })
  const fileId =
    found.status === 'found'
      ? found.file.id
      : (
          await c.get('storage').upload({
            allowedMimeTypes: [...USER_IMAGE_MIME_TYPES],
            file: new File([PNG], 'me.png', { type: 'image/png' }),
            folder,
            metadata: { [marker.key]: marker.value },
            userId,
          })
        ).id
  const checked = await checkHistoricalUserImage(c, {
    fileId,
    kind: 'avatar',
    userId,
  })
  if (checked.status !== 'ready') return checked.status
  const attached = await c
    .get('db')
    .transaction(
      async (tx) => await attachHistoricalUserImage(c, tx, checked.image),
    )
  if (attached.status === 'linked') await attached.afterCommit()

  return attached.status
}

const importAttachment = async (c: ServerContext) => {
  const wanted = {
    find: { marker: { key: 'archiveFile', value: 'transfer-file-1' } },
    folder: 'archive',
    userId: null,
    visibility: 'private',
  } as const
  const found = await findStoredFile(c, wanted, { checkObject: true })
  if (found.status === 'found') return found.file.id

  return (
    await c.get('storage').upload({
      file: new File(['map of 2014'], 'map.txt', { type: 'text/plain' }),
      folder: wanted.folder,
      keepFormat: true,
      metadata: { archiveFile: wanted.find.marker.value },
      userId: null,
      visibility: 'private',
    })
  ).id
}

/** What can be sent again at any time, and never counts twice. */
const importExtras = async (
  c: ServerContext,
  tx: ContentDatabase,
  { replyId, topicId }: { replyId: number; topicId: number },
  mapping: ImportedContentFollow['mapping'],
) => {
  const [starter, helper, fan] = await Promise.all(
    ['starter', 'helper', 'fan'].map(
      async (name) => await idOf(tx, `member:${name}`),
    ),
  )
  const maintenance: ContentHistoricalMaintenance[] = []
  const keep = <
    T extends { maintenance?: ContentHistoricalMaintenance; status: string },
  >(
    result: T,
  ): T => {
    if (result.maintenance) maintenance.push(result.maintenance)

    return result
  }

  const pin = keep(
    await insertHistoricalPin(c, tx, { at: DECIDED, by: null, topicId }),
  )
  const solution = keep(
    await insertHistoricalSolution(c, tx, {
      at: DECIDED,
      by: starter,
      commentId: replyId,
      topicId,
    }),
  )
  const poll = keep(
    await insertHistoricalPoll(c, tx, {
      allowVoteChange: false,
      closed: null,
      closesAt: DECIDED,
      createdAt: WRITTEN,
      maxChoices: 1,
      mode: 'single',
      options: [{ label: 'Lake' }, { label: 'Forest' }],
      question: 'Where to?',
      results: 'always',
      topicId,
    }),
  )
  if (poll.status === 'conflict') throw new Error(poll.reason)
  const ballots = keep(
    await insertHistoricalBallots(c, tx, {
      ballots: [starter, helper, fan].map((userId, index) => ({
        optionIds: [poll.optionIds[index % 2]],
        userId,
        votedAt: ANSWERED,
      })),
      pollId: poll.pollId,
      pollVersion: poll.version,
    }),
  )
  const reactions = await insertHistoricalReactions(c, tx, {
    reactions: [
      { createdAt: ANSWERED, reaction: 'like', userId: helper },
      { createdAt: DECIDED, reaction: 'love', userId: fan },
      // Their own.
      { createdAt: DECIDED, reaction: 'like', userId: starter },
    ].map((reaction) => ({ ...reaction, targetId: String(topicId) })),
    target: { pluginId, type: TOPIC },
  })
  await dispatchHistoricalReputationRecount(c, reactions.reputationUserIds, {
    tx,
  })

  const follow = {
    anonymous: false,
    delivery: { email: 'none', inApp: true },
    followedAt: ANSWERED,
    mapping,
  } as const
  const follows = [
    await insertImportedContentFollow(c, tx, {
      ...follow,
      contentTypeId: TOPIC,
      itemId: topicId,
      userId: helper,
    }),
    await insertImportedContentFollow(c, tx, {
      ...follow,
      anonymous: true,
      contentTypeId: forumContainers.id,
      itemId: await idOf(tx, 'forum:1'),
      userId: fan,
    }),
    await insertImportedMemberFollow(c, tx, {
      ...follow,
      followerId: helper,
      followingId: starter,
    }),
  ]
  const views = await insertHistoricalViews(c, tx, {
    claim: async (inner) => await note(inner, 'views:1', topicId),
    contentTypeId: TOPIC,
    itemId: topicId,
    views: 48_210,
  })
  await dispatchContentHistoricalMaintenance(c, maintenance, { tx })

  return [
    pin,
    solution,
    poll,
    ballots,
    ...reactions.results,
    ...follows,
    views,
  ].map(({ status }) => status)
}

const importTopic = async (c: ServerContext) => {
  const db = c.get('db')
  const known = await mapped(db, 'topic:1')
  if (known) {
    const ids = { replyId: await idOf(db, 'reply:1'), topicId: known.targetId }

    return await c
      .get('db')
      .transaction(async (tx) => await importExtras(c, tx, ids, 'replay'))
  }
  const fileId = await importAttachment(c)
  const comments = commentContent.editorialService?.(c, { pluginId })
  if (!comments) throw new Error('No editorial service.')
  const [author, helper, forum] = await Promise.all(
    ['member:starter', 'member:helper', 'forum:1'].map(
      async (key) => await idOf(db, key),
    ),
  )

  return await c.get('db').transaction(async (tx) => {
    const topic = await topicsOf(c).createHistorical(
      {
        author,
        body: { content: [paragraph('See topic 2')], type: 'doc' },
        forum,
        tags: Array.from({ length: TAGS_MAX }, (_, index) => index + 1),
        title: 'Which tent for autumn?',
      },
      {
        actor,
        state: {
          closed: null,
          createdAt: WRITTEN,
          publishedAt: WRITTEN,
          updatedAt: DECIDED,
        },
        tx,
      },
    )
    const file = await resolveContentAttachmentNode(c, tx, fileId)
    if (file.status === 'refused') throw new Error(file.code)
    const reply = await comments.createHistorical(
      {
        author: helper,
        body: { content: [paragraph('Take a map'), file.node], type: 'doc' },
        topic: topic.row.id,
      },
      { actor, state: { createdAt: ANSWERED, publishedAt: ANSWERED }, tx },
    )
    const bound = await bindContentAttachment(
      c,
      tx,
      { contentTypeId: 'forum.comment', field: 'body', itemId: reply.row.id },
      fileId,
    )
    if (bound.status === 'conflict') throw new Error(bound.reason)
    await note(tx, 'file', fileId)
    await dispatchContentHistoricalMaintenance(
      c,
      [topic.maintenance, reply.maintenance],
      { tx },
    )
    await note(tx, 'topic:1', topic.row.id, topic.revisionId)
    await note(tx, 'reply:1', reply.row.id, reply.revisionId)
    const statuses = await importExtras(
      c,
      tx,
      { replyId: reply.row.id, topicId: topic.row.id },
      'new',
    )
    if (mode === 'fail') throw new Error('The last step failed.')

    return statuses
  })
}

/** The link to a topic that was imported later. */
const correct = async (c: ServerContext) => {
  const topic = await mapped(c.get('db'), 'topic:1')
  if (!topic?.revisionId) throw new Error('The topic is not imported.')
  const { revisionId, targetId } = topic

  return await c.get('db').transaction(async (tx) => {
    const result = await topicsOf(c).updateHistorical(
      targetId,
      { body: { content: [paragraph('See /forum/topic/2')], type: 'doc' } },
      { actor, expectedRevisionId: revisionId, tx },
    )
    if (result.status === 'applied') {
      await dispatchContentHistoricalMaintenance(c, [result.maintenance], {
        tx,
      })
      await tx
        .update(archive)
        .set({ revisionId: result.revisionId })
        .where(eq(archive.key, 'topic:1'))
    }

    return result.status === 'conflict' ? result.reason : result.status
  })
}

const report = await withServerContext(vitNodeApiConfig, async (c) => {
  const people = await importPeople(c)
  const avatar = await importAvatar(c)
  if (mode === 'fail') {
    // The file outlives the transaction, as an upload always does.
    await importAttachment(c)
    const before = tableCounts()
    const failure = await importTopic(c).then(String, String)

    return { before, failure, left: tableCounts() }
  }
  const topic = await importTopic(c)
  if (mode === 'die') process.exit(9)

  return {
    avatar,
    correction: await correct(c),
    events,
    ids: Object.fromEntries(
      (await c.get('db').select().from(archive)).map(({ key, targetId }) => [
        key,
        targetId,
      ]),
    ),
    people,
    topic,
  }
})
process.stdout.write(`${JSON.stringify(report)}\n`)
