import type { QueryClient } from '@tanstack/react-query'
import type { AbstractIntlMessages } from 'use-intl'

import { intlQueryOptions } from '@vitnode/core/tanstack/i18n'
import { pageHead } from '@vitnode/core/tanstack/metadata'

import { withoutHmrTimestamp } from '@/lib/without-hmr-timestamp'
import { isEnglishOnlyPath } from '@/site/english-only'
import { HOME_DESCRIPTION, HOME_TITLE } from '@/site/home/metadata'
import { vitNodeConfig } from '@/vitnode.config'

import type { Screen } from './screens'

import {
  AUTHOR_NAME,
  AUTHOR_URL,
  LICENSE_URL,
  REPOSITORY_URL,
  SITE_ORIGIN,
} from './links'
import { SCREEN_SIZE, SCREENS } from './screens'

const BRAND_BLUE = '#3261bf'

export const stylesheetLink = (href: string) => ({
  href: withoutHmrTimestamp(href),
  rel: 'stylesheet',
})

export interface MarketingCrumb {
  name: string
  path: string
}

export interface MarketingPageMeta {
  breadcrumbs?: MarketingCrumb[]
  description: string
  /**
   * A real screen for the social card, in its light theme. Without one the
   * page gets the site's generated card.
   */
  ogImage?: Screen
  path: string
  title: string
}

export interface MarketingPageText {
  description: string
  locale: string
  title: string
}

const MARKETING_META_NAMESPACE = 'site.meta'

type TranslatedMarketingPage =
  | 'home'
  | 'plugin_blog'
  | 'plugin_forum'
  | 'plugins'
  | 'solutions'

const messageAt = (
  messages: AbstractIntlMessages,
  path: readonly string[],
): string | undefined => {
  let node: AbstractIntlMessages | string | undefined = messages
  for (const segment of path) {
    if (typeof node !== 'object') return undefined
    node = node[segment]
  }

  return typeof node === 'string' ? node : undefined
}

export const loadMarketingPageText = async (
  { locale, queryClient }: { locale: string; queryClient: QueryClient },
  page: TranslatedMarketingPage,
): Promise<MarketingPageText> => {
  const { messages } = await queryClient.query({
    ...intlQueryOptions({ locale, namespaces: [MARKETING_META_NAMESPACE] }),
    staleTime: 'static',
  })
  const pagePath = [...MARKETING_META_NAMESPACE.split('.'), page]
  const fallback = MARKETING_PAGES[page]

  return {
    description:
      messageAt(messages, [...pagePath, 'description']) ?? fallback.description,
    locale,
    title: messageAt(messages, [...pagePath, 'title']) ?? fallback.title,
  }
}

const everyLocale = (path: string) =>
  Object.fromEntries(vitNodeConfig.i18n.locales.map(({ code }) => [code, path]))

export const MARKETING_PAGES = {
  home: { description: HOME_DESCRIPTION, path: '/', title: HOME_TITLE },
  plugin_blog: {
    breadcrumbs: [
      { name: 'Plugins', path: '/plugins' },
      { name: 'Blog', path: '/plugins/blog' },
    ],
    ogImage: SCREENS.blogIndex,
    description:
      'The VitNode blog plugin: articles with categories, several authors, drafts, scheduled publishing and a translation for every field. See its real screens.',
    path: '/plugins/blog',
    title: 'Blog Plugin - Drafts, Scheduling and Translations',
  },
  plugin_forum: {
    breadcrumbs: [
      { name: 'Plugins', path: '/plugins' },
      { name: 'Forum', path: '/plugins/forum' },
    ],
    ogImage: SCREENS.forumFeed,
    description:
      'The VitNode forum plugin: a topic feed, replies with reactions and points, and a tree of forums you arrange in the admin panel. See its real screens.',
    path: '/plugins/forum',
    title: 'Forum Plugin - Topics, Replies, Reactions and Points',
  },
  plugins: {
    breadcrumbs: [{ name: 'Plugins', path: '/plugins' }],
    ogImage: SCREENS.adminArticles,
    description:
      'One plugin adds one whole feature. The blog and the forum each bring their own pages, admin screens and AI features. Or build a plugin of your own.',
    path: '/plugins',
    title: 'Plugins - Blog, Forum, AI and Features of Your Own',
  },
  solutions: {
    breadcrumbs: [{ name: 'Solutions', path: '/solutions' }],
    description:
      'Five sites built with VitNode: a help center, a membership site, an open-source hub, a gaming guild hub and a multilingual magazine, with roles and screens.',
    path: '/solutions',
    title: 'Solutions - Five Sites Built with VitNode',
  },
} satisfies Record<string, MarketingPageMeta>

const softwareNode = {
  '@id': `${SITE_ORIGIN}/#software`,
  '@type': 'SoftwareSourceCode',
  author: { '@type': 'Person', name: AUTHOR_NAME, url: AUTHOR_URL },
  codeRepository: REPOSITORY_URL,
  description: HOME_DESCRIPTION,
  license: LICENSE_URL,
  name: 'VitNode',
  programmingLanguage: 'TypeScript',
  runtimePlatform: 'Node.js',
  version: '2.0 canary',
}

const breadcrumbNode = (crumbs: MarketingCrumb[]) => ({
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', item: `${SITE_ORIGIN}/`, name: 'Home', position: 1 },
    ...crumbs.map(({ name, path }, index) => ({
      '@type': 'ListItem',
      item: new URL(path, SITE_ORIGIN).href,
      name,
      position: index + 2,
    })),
  ],
})

const structuredData = (
  page: MarketingPageMeta,
  url: string,
  locale: string,
) => ({
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@id': `${SITE_ORIGIN}/#website`,
      '@type': 'WebSite',
      inLanguage: 'en',
      name: 'VitNode',
      url: `${SITE_ORIGIN}/`,
    },
    {
      '@id': `${url}#webpage`,
      '@type': 'WebPage',
      about: { '@id': softwareNode['@id'] },
      description: page.description,
      inLanguage: locale,
      isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
      name: `${page.title} - VitNode`,
      url,
    },
    softwareNode,
    ...(page.breadcrumbs ? [breadcrumbNode(page.breadcrumbs)] : []),
  ],
})

/** Head tags for a marketing page, with `stylesheet` (a `?url` CSS import) linked. */
export const marketingHead = (
  page: MarketingPageMeta,
  text: Partial<MarketingPageText> | undefined,
  stylesheet: string,
) => {
  const description = text?.description ?? page.description
  const title = text?.title ?? page.title
  const locale = text?.locale ?? vitNodeConfig.i18n.defaultLocale
  const socialTitle = `${title} - VitNode`
  const head = pageHead({
    // English-only pages have no Polish version to point to.
    alternates: isEnglishOnlyPath(page.path)
      ? { [vitNodeConfig.i18n.defaultLocale]: page.path }
      : everyLocale(page.path),
    description,
    home: page.path === '/',
    locale,
    openGraph: {
      description,
      image: page.ogImage && {
        alt: page.ogImage.alt,
        height: SCREEN_SIZE.height,
        type: 'image/webp',
        url: page.ogImage.light.large,
        width: SCREEN_SIZE.width,
      },
      title: socialTitle,
      type: 'website',
    },
    robots: 'index, follow',
    title,
  })
  const url =
    head.links?.find(({ rel }) => rel === 'canonical')?.href ??
    new URL(page.path, SITE_ORIGIN).href

  return {
    links: [...(head.links ?? []), stylesheetLink(stylesheet)],
    meta: [...head.meta, { content: BRAND_BLUE, name: 'theme-color' }],
    scripts: [
      {
        children: JSON.stringify(
          structuredData({ ...page, description, title }, url, locale),
        ).replaceAll('<', '\\u003c'),
        type: 'application/ld+json',
      },
    ],
  }
}
