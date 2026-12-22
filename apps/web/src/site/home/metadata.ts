export const HOME_TITLE = 'Plugin-first app framework for AI coding agents'

export const HOME_DESCRIPTION =
  'VitNode is open source and comes with accounts and payments. Ask your AI agent to build a plugin that lets students book guitar lessons.'

export const homeOgImage = (locale: string) => ({
  height: 630,
  type: 'image/png',
  url: locale === 'pl' ? '/og-img-pl.png' : '/og-img.png',
  width: 1200,
})
