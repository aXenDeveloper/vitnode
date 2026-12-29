// A role, three members and a private forum, written with public package
// exports only. The first run fails after its last step and leaves nothing.
import { forumContainers } from '@vitnode/forum/content/forums'
import {
  type ContentAccessRulesError,
  type ContentAccessScopeRules,
} from '@vitnode/api/content'
import {
  CONTENT_SYSTEM_ACTOR,
  createContentContainerService,
  dispatchContentHistoricalMaintenance,
  setContentAccessRules,
} from '@vitnode/api/content/server'
import { insertAccountHold } from '@vitnode/api/lib/account-holds/holds'
import { applySystemAccountSanction } from '@vitnode/api/lib/moderation/sanctions/write'
import { insertImportedRole } from '@vitnode/api/models/role/import-role'
import { linkImportedIdentity } from '@vitnode/api/models/sso/import-identity'
import {
  type AccountImportError,
  insertImportedAccount,
} from '@vitnode/api/models/user/import-account'
import {
  type ServerContext,
  withServerContext,
} from '@vitnode/api/server-context'
import { camelCase } from 'drizzle-orm/pg-core'

import {
  events,
  ROLE,
  tableCounts,
  vitNodeApiConfig,
} from './vitnode.api.config.ts'

const pilot_members = camelCase.table('pilot_members', (t) => ({
  key: t.varchar({ length: 100 }).primaryKey(),
  targetId: t.integer().notNull(),
}))

/** bcrypt of "Synthetic-Pass1!", as another system would have stored it. */
const PASSWORD = '$2y$10$Ul/VuC3fVoK0lJC5mkBhC.GvSy3bvaE.vlfdtRhiksvllZhffSJfi'
const actor = CONTENT_SYSTEM_ACTOR
const kinds = ['active', 'held', 'restricted'] as const
type Kind = (typeof kinds)[number]

const importAll = async (c: ServerContext, { fail }: { fail: boolean }) =>
  await c.get('db').transaction(async (tx) => {
    const role = await insertImportedRole(c, tx, {
      name: [
        { languageCode: 'en', value: 'Archivists' },
        { languageCode: 'pl', value: 'Archiwiści' },
      ],
      settings: {
        allowReact: false,
        allowUploadFiles: false,
        editOwnContentMinutes: 30,
      },
    })

    const members: Record<Kind, number> = { active: 0, held: 0, restricted: 0 }
    const after = [role.afterCommit]
    for (const [index, kind] of kinds.entries()) {
      const { afterCommit, userId } = await insertImportedAccount(c, tx, {
        createdAt: new Date('2011-03-05T18:20:31.457Z'),
        email: `${kind}.member@gmail.com`,
        emailVerified: true,
        hashedPassword: PASSWORD,
        language: 'pl',
        name: `Old ${kind}`,
        roleId: ROLE.MEMBER,
        secondaryRoleIds: [role.roleId],
      })
      after.push(afterCommit)
      members[kind] = userId
      await linkImportedIdentity(c, tx, {
        providerAccountId: `7656119800000000${index}`,
        providerId: 'steam',
        userId,
      })
      await tx
        .insert(pilot_members)
        .values({ key: `member:${index}`, targetId: userId })
    }
    await insertAccountHold(tx, {
      actor: { type: 'system' },
      reason: 'identity_review',
      userId: members.held,
    })
    await applySystemAccountSanction(tx, {
      endsAt: null,
      requestKey: 'member:2',
      type: 'posting_restriction',
      userId: members.restricted,
    })

    const only = { mode: 'roles' as const, roleIds: [role.roleId] }
    const access: ContentAccessScopeRules = {
      comment: only,
      create: only,
      downloadAttachments: { mode: 'roles', roleIds: [] },
      read: only,
      view: only,
    }
    const forums = createContentContainerService(c, {
      definition: forumContainers,
      pluginId: '@vitnode/forum',
    })
    const secret = await forums.createIn(
      tx,
      { name: 'Archivists only', parentId: null, slug: 'archivists' },
      { access, actor, policies: { 'forum.topic': { publish: 'approve' } } },
    )
    await dispatchContentHistoricalMaintenance(c, [secret.maintenance], { tx })

    // A refusal costs nothing: the transaction goes on.
    const refused = await insertImportedAccount(c, tx, {
      createdAt: new Date('2011-03-05T18:20:31Z'),
      email: 'a.ctive.member+again@googlemail.com',
      emailVerified: false,
      hashedPassword: null,
      name: 'Somebody else',
      roleId: ROLE.MEMBER,
    }).catch((error: unknown) => error as AccountImportError)
    const kept = await setContentAccessRules(
      c,
      tx,
      { family: 'forum.forums', scopeId: secret.record.id },
      { ...access, view: { mode: 'everyone' } },
      { actor, expected: null },
    )
    const open = await forums
      .createIn(
        tx,
        { name: 'Unknown role' },
        {
          access: { ...access, read: { mode: 'roles', roleIds: [999] } },
          actor,
        },
      )
      .catch((error: unknown) => error as ContentAccessRulesError)
    if (fail) throw new Error('The last step failed.')

    return {
      after,
      forumId: secret.record.id,
      members,
      refused: [
        'code' in refused ? [refused.code, refused.userIds] : [],
        kept.status,
        'code' in open ? [open.code, open.roleIds] : [],
      ],
      roleId: role.roleId,
    }
  })

const result = await withServerContext(vitNodeApiConfig, async (c) => {
  const before = tableCounts()
  const failure = await importAll(c, { fail: true }).then(
    () => null,
    (error: unknown) => String(error),
  )
  const left = tableCounts()
  const { after, ...stored } = await importAll(c, { fail: false })
  for (const done of after) done()

  return { before, failure, left, stored }
})
process.stdout.write(`${JSON.stringify({ ...result, events })}\n`)
