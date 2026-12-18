import type { StoryChapters } from '@/site/solutions/story/chapters'

import type { PluginSlug } from '../slugs'

/** What each chapter shows and links to; its words are `site.plugins.<slug>.chapters.<index>`. */
export const pluginChapters: Record<PluginSlug, StoryChapters> = {
  forum: [
    {
      guide: '/docs/guides/forum/topics#comments',
      film: 'members-0',
    },
    {
      guide: '/docs/guides/forum/topics#sort-the-feed',
      screen: 'forumFeed',
    },
    {
      guide: '/docs/content-engine/access-categories',
      screen: 'adminForums',
      inset: 'vip',
    },
    {
      guide: '/docs/guides/forum/moderation#grant-moderators-a-forum',
      screen: 'forumTopic',
      inset: 'scope',
    },
    {
      guide: '/docs/dev/moderation/process-reports',
      film: 'moderation-1',
    },
  ],
  blog: [
    {
      guide: '/docs/guides/blog/translations#use-ai-helpers',
      film: 'ai-0',
    },
    {
      guide: '/docs/guides/blog#article-authors',
      screen: 'blogIndex',
    },
    {
      guide: '/docs/content-engine/editorial',
      screen: 'contentEditor',
      inset: 'history',
    },
    {
      guide: '/docs/guides/blog#comments',
      screen: 'blogPost',
      inset: 'bell',
    },
    {
      guide: '/docs/guides/blog/translations#translate-an-article',
      film: 'help-center-1',
    },
  ],
}
