// Only type-checked: what the packages must not accept. An error that stops
// being one fails the check.
import {
  CONTENT_SYSTEM_ACTOR,
  createContentContainerService,
  insertHistoricalViews,
  setContentAccessRules,
} from '@vitnode/api/content/server'
import { insertImportedProfileField } from '@vitnode/api/lib/profile-fields/import-field.server'
import { insertHistoricalReactions } from '@vitnode/api/lib/reactions/historical'
import { insertImportedContentFollow } from '@vitnode/api/models/follow/import-follow'
import { insertImportedRole } from '@vitnode/api/models/role/import-role'
import { linkImportedIdentity } from '@vitnode/api/models/sso/import-identity'
import { insertImportedAccount } from '@vitnode/api/models/user/import-account'
import { withServerContext } from '@vitnode/api/server-context'
import { insertHistoricalBallots } from '@vitnode/forum/api/history/ballots'
import { insertHistoricalPin } from '@vitnode/forum/api/history/pins'
import { forumApiPlugin } from '@vitnode/forum/config.api'
import { forumContainers } from '@vitnode/forum/content/forums'
import { topicContent } from '@vitnode/forum/database/topics'

import { vitNodeApiConfig } from './vitnode.api.config.ts'

const actor = CONTENT_SYSTEM_ACTOR
const everyone = { mode: 'everyone' } as const
const open = {
  comment: everyone,
  create: everyone,
  downloadAttachments: everyone,
  read: everyone,
}
const account = {
  createdAt: new Date(0),
  email: 'jan@example.com',
  emailVerified: true,
  hashedPassword: null,
  name: 'Jan',
  roleId: 1,
}
const { createdAt: _, ...undated } = account

export const refused = async () =>
  await withServerContext(vitNodeApiConfig, async (c) => {
    await c.get('db').transaction(async (tx) => {
      const name = [{ languageCode: 'en', value: 'Staff' }]
      // @ts-expect-error -- a role that may do everything
      await insertImportedRole(c, tx, { name, settings: { root: true } })
      // @ts-expect-error -- for an administrator to decide
      await insertImportedRole(c, tx, { name, settings: { requireMfa: true } })
      // @ts-expect-error -- no join date
      await insertImportedAccount(c, tx, undated)
      // @ts-expect-error -- an id of the caller's choice
      await insertImportedAccount(c, tx, { ...account, id: 5 })
      await linkImportedIdentity(c, tx, {
        // @ts-expect-error -- a number has lost its last digits
        providerAccountId: 76561198000000000,
        providerId: 'steam',
        userId: 1,
      })

      const forums = createContentContainerService(c, {
        definition: forumContainers,
        pluginId: '@vitnode/forum',
      })
      // @ts-expect-error -- nobody said who may read it
      await forums.createIn(tx, { name: 'Open' }, { actor })
      // @ts-expect-error -- `view` has no answer
      await forums.createIn(tx, { name: 'Open' }, { access: open, actor })
      await setContentAccessRules(
        c,
        tx,
        { family: 'forum.forums', scopeId: 1 },
        { ...open, view: 'inherit' },
        // @ts-expect-error -- it would overwrite what nobody looked at
        { actor },
      )

      const topics = topicContent.editorialService?.(c, {
        pluginId: '@vitnode/forum',
      })
      // @ts-expect-error -- nobody said which text it was planned against
      await topics?.updateHistorical(1, { title: 'New' }, { actor, tx })
      // @ts-expect-error -- nobody said that it isn't known who did it
      await insertHistoricalPin(c, tx, { at: new Date(0), topicId: 1 })
      await insertHistoricalBallots(c, tx, {
        // @ts-expect-error -- a vote of a guest
        ballots: [{ optionIds: [1], userId: null, votedAt: new Date(0) }],
        pollId: 1,
        pollVersion: 1,
      })
      const reaction = {
        createdAt: new Date(0),
        reaction: 'like',
        targetId: '1',
        userId: 1,
      }
      await insertHistoricalReactions(c, tx, {
        // @ts-expect-error -- points are what the catalog says
        reactions: [{ ...reaction, points: 5 }],
        target: { pluginId: '@vitnode/forum', type: 'forum.topic' },
      })
      // @ts-expect-error -- whether it was imported before
      await insertImportedContentFollow(c, tx, {
        anonymous: true,
        contentTypeId: 'forum.topic',
        delivery: { email: 'none', inApp: false },
        followedAt: new Date(0),
        itemId: 1,
        userId: 1,
      })
      // @ts-expect-error -- nothing says that they weren't added before
      await insertHistoricalViews(c, tx, {
        contentTypeId: 'forum.topic',
        itemId: 1,
        views: 9,
      })
      // @ts-expect-error -- nobody said who may see it
      await insertImportedProfileField(c, tx, {
        categoryId: 1,
        editableBy: 'member',
        key: 'tent',
        label: name,
        required: false,
        roleIds: [],
        status: 'active',
        type: 'url',
      })
      // @ts-expect-error -- a number of tags as text
      forumApiPlugin({ topicTagsMax: '10' })
    })
  })
