export const HOME_TITLE = 'Open-Source App Framework for AI Coding Agents'

export const HOME_DESCRIPTION =
  'VitNode is an open-source app framework with accounts and payments built in. Your first prompt can be “Let students book a guitar lesson.”'

export const homeOgImage = (locale: string) => ({
  height: 630,
  type: 'image/png',
  url: locale === 'pl' ? '/og-img-pl.png' : '/og-img.png',
  width: 1200,
})
