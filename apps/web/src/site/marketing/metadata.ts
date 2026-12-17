import { getIntlRuntime } from '@vitnode/core/tanstack/i18n'
import { pageHead } from '@vitnode/core/tanstack/metadata'

import { withoutHmrTimestamp } from '@/lib/without-hmr-timestamp'
import { HOME_DESCRIPTION, HOME_TITLE, homeOgImage } from '@/site/home/metadata'
import { vitNodeConfig } from '@/vitnode.config'

import type { MessagesContext } from './messages'
import type { ScreenKey } from './screens'

import {
  AUTHOR_NAME,
  AUTHOR_URL,
  LICENSE_URL,
  REPOSITORY_URL,
  SITE_ORIGIN,
} from './links'
import { loadSiteTranslator } from './messages'
import { SCREEN_SIZE, SCREENS } from './screens'

const BRAND_BLUE = '#3261bf'

export const stylesheetLink = (href: string) => ({
  href: withoutHmrTimestamp(href),
  rel: 'stylesheet',
})

export interface MarketingPageMeta {
  /** The path of every page from the home page's child down to this one. */
  breadcrumbs?: readonly string[]
  description: string
  /** Use the Coast illustration, a light app screenshot or, by default, a generated card. */
  ogImage?: 'coast' | ScreenKey
  path: string
  title: string
}

/** A page's head in the visitor's language, from its route's loader. */
export interface MarketingPageText {
  /** The home page's name, then one for each path in `breadcrumbs`. */
  breadcrumbs?: readonly string[]
  description: string
  imageAlt?: string
  locale: string
  title: string
}

const MARKETING_META_NAMESPACES = ['site.meta', 'site.menu', 'site.screens']

type TranslatedMarketingPage =
  | 'home'
  | 'plugin_blog'
  | 'plugin_forum'
  | 'plugins'
  | 'solutions'

export const loadMarketingPageText = async (
  context: MessagesContext,
  page: TranslatedMarketingPage,
): Promise<MarketingPageText> => {
  const t = await loadSiteTranslator(context, MARKETING_META_NAMESPACES)
  const meta: MarketingPageMeta = MARKETING_PAGES[page]

  return {
    breadcrumbs: meta.breadcrumbs && [
      t('menu.home'),
      // Each path's last segment is also its name's key in the menu.
      ...meta.breadcrumbs.map((path) =>
        t(`menu.${path.slice(path.lastIndexOf('/') + 1)}`),
      ),
    ],
    description: t(`meta.${page}.description`),
    imageAlt:
      meta.ogImage === 'coast'
        ? t('screens.coast', {
            title: t('meta.home.imageTitle').replaceAll('\n', ' '),
          })
        : meta.ogImage && t(`screens.${meta.ogImage}`),
    locale: context.locale,
    title: t(`meta.${page}.title`),
  }
}

const everyLocale = (path: string) =>
  Object.fromEntries(vitNodeConfig.i18n.locales.map(({ code }) => [code, path]))

export const MARKETING_PAGES = {
  home: {
    description: HOME_DESCRIPTION,
    ogImage: 'coast',
    path: '/',
    title: HOME_TITLE,
  },
  plugin_blog: {
    breadcrumbs: ['/plugins', '/plugins/blog'],
    ogImage: 'blogIndex',
    description:
      'The VitNode blog plugin: articles with categories, several authors, drafts, scheduled publishing and a translation for every field. See its real screens.',
    path: '/plugins/blog',
    title: 'Blog Plugin - Drafts, Scheduling and Translations',
  },
  plugin_forum: {
    breadcrumbs: ['/plugins', '/plugins/forum'],
    ogImage: 'forumFeed',
    description:
      'The VitNode forum plugin: a topic feed, replies with reactions and points, and a tree of forums you arrange in the admin panel. See its real screens.',
    path: '/plugins/forum',
    title: 'Forum Plugin - Topics, Replies, Reactions and Points',
  },
  plugins: {
    breadcrumbs: ['/plugins'],
    ogImage: 'adminArticles',
    description:
      'One plugin adds one whole feature. The blog and the forum each bring their own pages, admin screens and AI features. Or build a plugin of your own.',
    path: '/plugins',
    title: 'Plugins - Blog, Forum, AI and Features of Your Own',
  },
  solutions: {
    breadcrumbs: ['/solutions'],
    description:
      'Explore VitNode with interactive demos and app recordings. See AI tools, security, moderation, deployment, member accounts and five ways to use them.',
    path: '/solutions',
    title: 'Solutions for Business and Community Apps',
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

const breadcrumbNode = (
  paths: readonly string[],
  names: readonly string[],
  url: string,
  locale: string,
) => ({
  '@type': 'BreadcrumbList',
  itemListElement: ['/', ...paths].map((path, index) => ({
    '@type': 'ListItem',
    item: new URL(
      getIntlRuntime().localeRouting.localizePathname(path, locale),
      url,
    ).href,
    name: names[index],
    position: index + 1,
  })),
})

const structuredData = (
  page: MarketingPageMeta,
  url: string,
  locale: string,
  crumbNames: readonly string[] | undefined,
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
    ...(page.breadcrumbs && crumbNames
      ? [breadcrumbNode(page.breadcrumbs, crumbNames, url, locale)]
      : []),
  ],
})

const marketingImage = (
  image: MarketingPageMeta['ogImage'],
  locale: string,
  alt?: string,
) => {
  if (!image) return undefined
  if (image === 'coast')
    return { ...homeOgImage(locale), alt: alt ?? 'VitNode' }

  return {
    ...SCREEN_SIZE,
    alt,
    type: 'image/webp',
    url: SCREENS[image].light.large,
  }
}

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
    alternates: everyLocale(page.path),
    description,
    home: page.path === '/',
    locale,
    openGraph: {
      description,
      image: marketingImage(page.ogImage, locale, text?.imageAlt),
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
          structuredData(
            { ...page, description, title },
            url,
            locale,
            text?.breadcrumbs,
          ),
        ).replaceAll('<', '\\u003c'),
        type: 'application/ld+json',
      },
    ],
  }
}
