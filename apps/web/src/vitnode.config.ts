import {
  BookOpenIcon,
  ChatsIcon,
  CompassIcon,
  GameControllerIcon,
  GlobeIcon,
  LifebuoyIcon,
  LightbulbIcon,
  MegaphoneIcon,
  RocketIcon,
  ShieldIcon,
  SparkleIcon,
  StarIcon,
  UsersIcon,
  NewspaperIcon,
  PuzzlePieceIcon,
} from '@phosphor-icons/react/ssr'
import { blogPlugin } from '@vitnode/blog/config'
import { LogoVitNodeBrand } from '@vitnode/core/components/logo-vitnode'
import { buildConfig } from '@vitnode/core/vitnode.config'
import { forumPlugin } from '@vitnode/forum/config'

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
      {
        href: '/plugins',
        icon: PuzzlePieceIcon,
        items: [
          {
            description: 'site.menu.forum_plugin',
            href: '/plugins/forum',
            icon: ChatsIcon,
            presentation: {
              type: 'group',
              heading: 'site.menu.official_plugins',
            },
            title: 'site.menu.forum',
          },
          {
            description: 'site.menu.blog_plugin',
            href: '/plugins/blog',
            icon: NewspaperIcon,
            title: 'site.menu.blog',
          },
          {
            description: 'site.menu.create_plugin_description',
            href: '/docs/dev/plugins/create',
            icon: PuzzlePieceIcon,
            presentation: {
              type: 'featured',
              image: '/brand/vitnode-cover-discord-server-960x540.png',
            },
            title: 'site.menu.create_plugin',
          },
        ],
        title: 'site.menu.plugins',
      },
      {
        href: '/solutions',
        icon: LightbulbIcon,
        items: [
          {
            description: 'site.menu.members_description',
            href: '/solutions/members',
            icon: UsersIcon,
            presentation: { type: 'group', heading: 'site.menu.community' },
            title: 'site.solutions.names.members',
          },
          {
            description: 'site.menu.security_description',
            href: '/solutions/security',
            icon: ShieldIcon,
            title: 'site.solutions.names.security',
          },
          {
            description: 'site.menu.moderation_description',
            href: '/solutions/moderation',
            icon: MegaphoneIcon,
            title: 'site.solutions.names.moderation',
          },
          {
            description: 'site.menu.ai_description',
            href: '/solutions/ai',
            icon: SparkleIcon,
            presentation: { type: 'group', heading: 'site.menu.development' },
            title: 'site.solutions.names.ai',
          },
          {
            description: 'site.menu.deployment_description',
            href: '/solutions/deployment',
            icon: RocketIcon,
            title: 'site.solutions.names.deployment',
          },
          {
            description: 'site.menu.open_source_hub_description',
            href: '/solutions/open-source-hub',
            icon: PuzzlePieceIcon,
            title: 'site.solutions.names.open-source-hub',
          },
          {
            description: 'site.menu.help_center_description',
            href: '/solutions/help-center',
            icon: LifebuoyIcon,
            presentation: { type: 'group', heading: 'site.menu.use_cases' },
            title: 'site.solutions.names.help-center',
          },
          {
            description: 'site.menu.membership_site_description',
            href: '/solutions/membership-site',
            icon: StarIcon,
            title: 'site.solutions.names.membership-site',
          },
          {
            description: 'site.menu.multilingual_magazine_description',
            href: '/solutions/multilingual-magazine',
            icon: GlobeIcon,
            title: 'site.solutions.names.multilingual-magazine',
          },
          {
            description: 'site.menu.guild_description',
            href: '/solutions/gaming-guild',
            icon: GameControllerIcon,
            presentation: { type: 'featured', image: '/solutions/guild.svg' },
            title: 'site.solutions.names.gaming-guild',
          },
        ],
        title: 'site.menu.solutions',
      },
      { href: '/blog', icon: NewspaperIcon, title: 'site.menu.blog' },
      {
        href: '/forum',
        icon: ChatsIcon,
        items: [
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
  plugins: [blogPlugin(), forumPlugin()],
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
