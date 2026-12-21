import '@tanstack/react-start/server-only'
import { buildServerConfig } from '@vitnode/core/vitnode.config'

import { packageMessages } from '@/generated/package-messages.gen'
import { appMessages } from '@/locales/app'
import { PRERENDERED_PATHS } from '@/site/prerender'
import { vitNodeConfig } from '@/vitnode.config'

export const vitNodeServerConfig = buildServerConfig({
  config: vitNodeConfig,
  messages: appMessages,
  packageMessages,
  seo: {
    sitemap: { paths: PRERENDERED_PATHS },
  },
})
