import type { DocsOptions } from '@vitnode/docs/options'

export const help = {
  source: 'hybrid',
  dir: 'content/help',
  baseUrl: '/help',
  showSource: true,
  repository: {
    url: 'https://github.com/aXenDeveloper/vitnode',
    branch: 'canary',
    path: 'apps/web/content/help',
  },
} as const satisfies DocsOptions
