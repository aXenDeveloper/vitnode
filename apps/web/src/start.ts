import { createMiddleware } from '@tanstack/react-start'
import { createVitNodeStart } from '@vitnode/core/tanstack/start'

import { markdownNegotiationMiddleware } from '@/docs/markdown-negotiation'
import { help } from '@/help.config'
import { vitNodeConfig } from '@/vitnode.config'

const handbookExports = createMiddleware().server(async ({ next, request }) => {
  const { pathname } = new URL(request.url)
  const prefix = vitNodeConfig.i18n.locales.find(({ code }) =>
    pathname.startsWith(`/${code}${help.baseUrl}/`),
  )?.code
  const base = prefix ? `/${prefix}${help.baseUrl}` : help.baseUrl
  if (pathname.startsWith(base + '/') && /\.(md|txt)$/.test(pathname)) {
    const { documentationResponse } = await import('@vitnode/docs/server')
    const exported = await documentationResponse(
      request,
      base,
      prefix ?? vitNodeConfig.i18n.defaultLocale,
    )
    if (exported) return exported
  }
  return await next()
})

export const startInstance = createVitNodeStart({
  config: vitNodeConfig,
  requestMiddleware: [markdownNegotiationMiddleware, handbookExports],
})
