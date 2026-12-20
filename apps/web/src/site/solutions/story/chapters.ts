import type { SolutionSlug } from '../catalog'
import type { Photo } from './topics'

export type Recording =
  `${Exclude<SolutionSlug, 'gaming-guild' | 'multilingual-magazine' | 'open-source-hub'>}-${0 | 1}`

interface Film {
  film: Recording
  guide: string
}
interface Screen {
  guide: string
  inset?: Photo
  screen: Photo
}

export type StoryChapters = [Film, ...Screen[], Film]

/** What each chapter shows and links to; its words are `<page>.chapters.<index>`. */
export const chapters: Record<SolutionSlug, StoryChapters> = {
  ai: [
    {
      guide: '/docs/dev/ai/admin',
      film: 'ai-0',
    },
    {
      guide: '/docs/dev/ai/quick-ask',
      screen: 'aiReview',
    },
    {
      guide: '/docs/dev/ai/automatic-translation',
      screen: 'aiTranslation',
      inset: 'translationSettings',
    },
    {
      guide: '/docs/dev/ai/admin',
      screen: 'aiUsage',
    },
    {
      guide: '/docs/dev/ai/costs-and-limits',
      film: 'ai-1',
    },
  ],
  security: [
    {
      guide: '/docs/dev/passkeys/using-passkeys',
      film: 'security-0',
    },
    {
      guide: '/docs/dev/working-with-users/two-factor',
      screen: 'twoFactor',
    },
    {
      guide: '/docs/guides/users/create-role',
      screen: 'roles',
    },
    {
      guide: '/docs/dev/working-with-users/staff-permissions',
      screen: 'adminArticles',
      inset: 'staff',
    },
    {
      guide: '/docs/dev/moderation/scoped-permissions',
      screen: 'scope',
    },
    {
      guide: '/docs/dev/advanced/auth',
      film: 'security-1',
    },
  ],
  moderation: [
    {
      guide: '/docs/guides/moderation/word-filter',
      film: 'moderation-0',
    },
    {
      guide: '/docs/dev/moderation/review-approvals',
      screen: 'approval',
    },
    {
      guide: '/docs/dev/moderation/process-reports',
      screen: 'queue',
      inset: 'report',
    },
    {
      guide: '/docs/dev/moderation/issue-warnings',
      screen: 'warning',
    },
    {
      guide: '/docs/dev/moderation/process-reports',
      film: 'moderation-1',
    },
  ],
  deployment: [
    {
      guide: '/docs/dev/debugging',
      film: 'deployment-0',
    },
    {
      guide: '/docs/dev/deployments/self-hosted',
      screen: 'dashboard',
    },
    {
      guide: '/docs/dev/deployments/docker',
      screen: 'contentEditor',
      inset: 'articleList',
    },
    {
      guide: '/docs/dev/email',
      screen: 'integrations',
    },
    {
      guide: '/docs/dev/storage/s3-r2',
      film: 'deployment-1',
    },
  ],
  members: [
    {
      guide: '/docs/dev/mentions',
      film: 'members-0',
    },
    {
      guide: '/docs/dev/working-with-users/profile-tabs',
      screen: 'profile',
    },
    {
      guide: '/docs/guides/users/profile-fields',
      screen: 'profileFields',
    },
    {
      guide: '/docs/content-engine/follows',
      screen: 'forumTopic',
      inset: 'bell',
    },
    {
      guide: '/docs/dev/notifications/preferences',
      screen: 'preferences',
    },
    {
      guide: '/docs/dev/notifications/email-and-digests',
      film: 'members-1',
    },
  ],
  'help-center': [
    {
      guide: '/docs/content-engine/search',
      film: 'help-center-0',
    },
    {
      guide: '/docs/guides/forum',
      screen: 'forumTopic',
    },
    {
      guide: '/docs/content-engine/editorial',
      screen: 'contentEditor',
      inset: 'history',
    },
    {
      guide: '/docs/content-engine/seo',
      screen: 'blogPost',
    },
    {
      guide: '/docs/content-engine/localization',
      film: 'help-center-1',
    },
  ],
  'membership-site': [
    {
      guide: '/docs/dev/ai/costs-and-limits',
      film: 'membership-site-0',
    },
    {
      guide: '/docs/content-engine/access',
      screen: 'restricted',
    },
    {
      guide: '/docs/content-engine/access-categories',
      screen: 'adminForums',
      inset: 'vip',
    },
    {
      guide: '/docs/content-engine/access-attachments',
      screen: 'attachment',
    },
    {
      guide: '/docs/content-engine/access-behavior',
      film: 'membership-site-1',
    },
  ],

  'open-source-hub': [
    {
      guide: '/docs/dev/ai/admin',
      film: 'ai-0',
    },
    {
      guide: '/docs/dev/working-with-users/staff-permissions',
      screen: 'roles',
    },
    {
      guide: '/docs/guides/blog',
      screen: 'blogIndex',
      inset: 'articleList',
    },
    {
      guide: '/docs/guides/forum',
      screen: 'forumTopic',
    },
    {
      guide: '/docs/dev/mentions',
      film: 'members-0',
    },
  ],
  'gaming-guild': [
    {
      guide: '/docs/content-engine/access-categories',
      film: 'membership-site-1',
    },
    {
      guide: '/docs/dev/sso/discord',
      screen: 'login',
    },
    {
      guide: '/docs/guides/users/create-role',
      screen: 'roles',
      inset: 'vip',
    },
    {
      guide: '/docs/guides/forum',
      screen: 'forumPage',
    },
    {
      guide: '/docs/dev/notifications/preferences',
      film: 'members-1',
    },
  ],
  'multilingual-magazine': [
    {
      guide: '/docs/content-engine/localization',
      film: 'help-center-1',
    },
    {
      guide: '/docs/content-engine/editorial',
      screen: 'history',
    },
    {
      guide: '/docs/content-engine/editorial-scheduling',
      screen: 'contentEditor',
      inset: 'articleList',
    },
    {
      guide: '/docs/content-engine/seo',
      screen: 'blogPost',
    },
    {
      guide: '/docs/dev/ai/costs-and-limits',
      film: 'ai-1',
    },
  ],
}
