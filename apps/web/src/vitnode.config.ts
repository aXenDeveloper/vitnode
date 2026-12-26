import { achievementsPlugin } from '@vitnode/achievements/config'
import {
  BookOpenIcon,
  ChatsIcon,
  CompassIcon,
  LightbulbIcon,
  MedalIcon,
  NewspaperIcon,
  PuzzlePieceIcon,
} from '@phosphor-icons/react/ssr'
import { blogPlugin } from '@vitnode/blog/config'
import { LogoVitNodeBrand } from '@vitnode/core/components/logo-vitnode'
import { buildConfig } from '@vitnode/core/vitnode.config'
import { forumPlugin } from '@vitnode/forum/config'
import { invitationsPlugin } from '@vitnode/invitations/config'

export const vitNodeConfig = buildConfig({
  documentSecurity: {
    headers: {
      // One year. `vitnode.com` and `www` always redirect to HTTPS; check every
      // other subdomain before adding `includeSubDomains`.
      'Strict-Transport-Security': 'max-age=31536000',
    },
  },
  editor: {
    emojis: [
      {
        emojis: [
          {
            name: 'vitnode',
            src: '/logo_vitnode_icon.svg',
            tags: ['logo', 'brand'],
          },
        ],
        label: 'VitNode',
      },
    ],
    // Off until the key is set. The browser calls GIPHY itself, so it's public.
    giphy: { apiKey: import.meta.env?.VITE_GIPHY_API_KEY },
  },
  i18n: {
    defaultLocale: 'en',
    locales: [
      { code: 'en', name: 'English' },
      { code: 'pl', name: 'Polski' },
    ],
    routePaths: {
      pl: {
        '/blog/article/:slug': '/blog/artykul/:slug',
        '/discover': '/odkrywaj',
        '/search': '/szukaj',
        '/users/:nameCode': '/uzytkownicy/:nameCode',
      },
    },
    timeZone: 'UTC',
  },
  logo: LogoVitNodeBrand,
  metadata: {
    description:
      'VitNode is a plugin-first app framework for AI agents. It’s open source and built on TanStack Start, Hono.js and PostgreSQL.',
    shortTitle: 'VitNode',
    title: 'VitNode',
    twitterSite: '@vitnode',
  },
  navigation: {
    header: [
      { href: '/docs', icon: BookOpenIcon, title: 'site.menu.docs' },
      { href: '/plugins', icon: PuzzlePieceIcon, title: 'site.menu.plugins' },
      {
        href: '/solutions',
        icon: LightbulbIcon,
        title: 'site.menu.solutions',
      },
      { href: '/blog', icon: NewspaperIcon, title: 'site.menu.blog' },
      {
        href: '/forum',
        icon: ChatsIcon,
        items: [
          {
            href: '/achievements',
            icon: MedalIcon,
            title: 'site.menu.achievements',
          },
          {
            description: 'site.menu.discover_description',
            href: '/discover',
            icon: CompassIcon,
            title: 'site.menu.discover',
          },
        ],
        title: 'site.menu.community',
      },
    ],
    // Search and Notifications open a panel from the bottom on phones.
    mobileBottomBar: [
      { href: '/forum', icon: ChatsIcon, title: 'site.menu.forum' },
      { item: { itemId: 'search', pluginId: '@vitnode/core' } },
      { item: { itemId: 'notifications', pluginId: '@vitnode/core' } },
    ],
  },
  plugins: [blogPlugin(), forumPlugin(), achievementsPlugin(), invitationsPlugin()],
  theme: {
    defaultTheme: 'system',
  },
  // Defaults of the runtime `/site.webmanifest` and the document icons;
  // AdminCP → System → General can override the name, colors and icons.
  webApp: {
    backgroundColor: '#f9fafb',
    documentThemeColor: { dark: '#0c0e12', light: '#f9fafb' },
    favicons: [
      {
        href: '/favicon.ico',
        rel: 'icon',
        sizes: '32x32',
        type: 'image/x-icon',
      },
      { href: '/logo_vitnode_icon.svg', rel: 'icon', type: 'image/svg+xml' },
      {
        href: '/apple-touch-icon.png',
        rel: 'apple-touch-icon',
        sizes: '180x180',
      },
    ],
    icons: [
      { sizes: '192x192', src: '/icon-192.png', type: 'image/png' },
      { sizes: '512x512', src: '/icon-512.png', type: 'image/png' },
      {
        purpose: 'maskable',
        sizes: '512x512',
        src: '/icon-maskable-512.png',
        type: 'image/png',
      },
      {
        sizes: 'any',
        src: '/logo_vitnode_icon.svg',
        type: 'image/svg+xml',
      },
    ],
    themeColor: '#f9fafb',
  },
})

export type Locale = (typeof vitNodeConfig.i18n.locales)[number]['code']
