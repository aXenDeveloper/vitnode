import type { AppMessagesMap } from '@vitnode/core/lib/i18n/types'

/**
 * This app's own translations, merged over whatever each package ships.
 *
 * Polish is here in full rather than in the packages: `@vitnode/core`,
 * `@vitnode/blog` and `@vitnode/chats` ship English, and every other language
 * an install wants is the install's own. Each file is the package's web and email strings in one
 * tree, which is the shape `vitnode i18n:check` and `i18n:update` read - the
 * API registers the same file through `vitnode.api.config.ts`.
 */
export const appMessages: AppMessagesMap = {
  en: {
    site: async () => await import('./site/en.json'),
  },
  pl: {
    '@vitnode/blog': async () => await import('./@vitnode/blog/pl.json'),
    '@vitnode/chats': async () => await import('./@vitnode/chats/pl.json'),
    '@vitnode/core': async () => await import('./@vitnode/core/pl.json'),
    '@vitnode/forum': async () => await import('./@vitnode/forum/pl.json'),
    site: async () => await import('./site/pl.json'),
  },
}
