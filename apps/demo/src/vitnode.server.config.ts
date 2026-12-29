import '@tanstack/react-start/server-only'
import { buildServerConfig } from '@vitnode/core/vitnode.config'

import { packageMessages } from '@/generated/package-messages.gen'
import { appMessages } from '@/locales/app'
import { vitNodeConfig } from '@/vitnode.config'

export const vitNodeServerConfig = buildServerConfig({
  config: vitNodeConfig,
  messages: appMessages,
  packageMessages,
  // The demo holds sample content, so search engines shouldn't list it.
  seo: { indexing: false },
})
