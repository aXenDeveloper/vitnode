import type { ScreenKey } from '@/site/marketing/screens'

import type { SolutionSlug } from '../catalog'

import attachment from '../../../../content/docs/content-engine/access-attachment-restricted.webp'
import vip from '../../../../content/docs/content-engine/access-dialog-vip.webp'
import restricted from '../../../../content/docs/content-engine/access-forum-restricted.webp'
import articleList from '../../../../content/docs/content-engine/admincp-article-list.webp'
import history from '../../../../content/docs/content-engine/editorial-history.webp'
import translationSettings from '../../../../content/docs/dev/ai/automatic-translation-settings.webp'
import approval from '../../../../content/docs/dev/moderation/approvals-queue.webp'
import queue from '../../../../content/docs/dev/moderation/moderation-modcp-queue.webp'
import report from '../../../../content/docs/dev/moderation/moderation-modcp-report.webp'
import scope from '../../../../content/docs/dev/moderation/moderation-scope-editor.webp'
import warning from '../../../../content/docs/dev/moderation/warning-form.webp'
import preferences from '../../../../content/docs/dev/notifications/notification-preferences-row.webp'
import bell from '../../../../content/docs/dev/notifications/notifications-bell.webp'
import search from '../../../../content/docs/dev/search-suggestions-dialog.webp'
import staff from '../../../../content/docs/dev/working-with-users/staff-permissions-editor.webp'
import twoFactor from '../../../../content/docs/dev/working-with-users/two-factor-setup.webp'
import profileFields from '../../../../content/docs/guides/users/profile-fields-editor.webp'
export const photos = {
  attachment,
  history,
  articleList,
  staff,
  translationSettings,
  queue,
  warning,
  preferences,
  profileFields,
  approval,
  report,
  scope,
  bell,
  restricted,
  vip,
  search,
  twoFactor,
}
export type Photo = keyof typeof photos | ScreenKey
/** Where a page leads; its words are `site.solutions.pages.<topic>`. */
export interface Page {
  /** The prompt to copy. In English in every locale, like the agent setup instructions. */
  brief: string
  guide: string
  next: SolutionSlug
}
export const pages: Record<SolutionSlug, Page> = {
  ai: {
    brief:
      'Plan a job board on VitNode. Use the Content Engine for a Job with location, salary and an application link. Show the generated admin workflow, a public listing and a test for draft visibility.',
    guide: '/docs/dev/ai/quick-ask',
    next: 'deployment',
  },
  security: {
    brief:
      'Design a VitNode access policy for a magazine. Show the member, editor, moderator and administrator permissions in a table. Keep the public and AdminCP sessions separate. Include checks for a revoked device and a draft article.',
    guide: '/docs/guides/users/create-role',
    next: 'moderation',
  },
  moderation: {
    brief:
      'Plan moderation for a VitNode marketplace plugin. Enable reports on listings, hold submissions containing a flagged phrase and scope moderators to one category. Show the approval path and what the author sees.',
    guide: '/docs/dev/moderation/word-filter',
    next: 'members',
  },
  deployment: {
    brief:
      'Create a deployment checklist for this VitNode app. Ask where I want to host it. Identify PostgreSQL, file storage, environment variables, migrations, backup and health checks. Explain runtime limits and propose a rollback plan. Do not deploy anything.',
    guide: '/docs/dev/deployments/self-hosted',
    next: 'security',
  },
  members: {
    brief:
      'Plan a VitNode course plugin that reuses member accounts, adds a profile tab for completed lessons and sends a notification on a new reply. Check visibility and notification preferences before delivery.',
    guide: '/docs/dev/working-with-users/profile-tabs',
    next: 'membership-site',
  },
  'help-center': {
    brief:
      'Build a VitNode help center. Model a searchable Guide with product, version and localized steps. Include drafts, revision history and a public article page. Show how an editor updates an answer without exposing an unpublished draft.',
    guide: '/docs/guides/forum',
    next: 'open-source-hub',
  },
  'membership-site': {
    brief:
      'Design a VitNode membership site for a publication. Keep the main archive public. Give supporters early access to a private discussion through an additional role. Test a guest, a member and a supporter, including removal of the supporter role.',
    guide: '/docs/guides/users/create-role',
    next: 'help-center',
  },
  'open-source-hub': {
    brief:
      'Create a VitNode release hub. Let contributors draft release notes and maintainers publish them. Include a version, repository URL and summary, then invite readers to comment on the release.',
    guide: '/docs/guides/blog',
    next: 'gaming-guild',
  },
  'gaming-guild': {
    brief:
      'Build a guild hub in VitNode with Discord sign-in, a public recruitment forum and a private officers’ room. Use roles for recruits, members and officers. Keep raid sign-ups in a separate plugin.',
    guide: '/docs/dev/sso/discord',
    next: 'multilingual-magazine',
  },
  'multilingual-magazine': {
    brief:
      'Set up an English and Polish publication with VitNode Blog. Share the cover image, localize the headline and text, and give editors a review step before publication. Verify both public URLs and language alternates.',
    guide: '/docs/content-engine/localization',
    next: 'ai',
  },
}
