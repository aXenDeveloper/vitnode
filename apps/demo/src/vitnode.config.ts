import {
  ChatsIcon,
  CompassIcon,
  NewspaperIcon,
} from '@phosphor-icons/react/ssr'
import { createElement } from 'react'
import { blogPlugin } from '@vitnode/blog/config'
import { LogoVitNodeBrand } from '@vitnode/core/components/logo-vitnode'
import { buildConfig } from '@vitnode/core/vitnode.config'
import { forumPlugin } from '@vitnode/forum/config'

export const vitNodeConfig = buildConfig({
  documentSecurity: {
    headers: { 'Strict-Transport-Security': 'max-age=31536000' },
  },
  editor: {
    emojis: [
      {
        emojis: [
          {
            name: 'brewnotes',
            src: '/emoji/brew.svg',
            tags: ['coffee', 'kawa'],
          },
          {
            name: 'vitnode',
            src: '/logo_vitnode_icon.svg',
            tags: ['logo', 'brand'],
          },
        ],
        label: 'VitNode',
      },
    ],
    contributions: [
      {
        id: 'coffee.ratio',
        action: ({ editor }) =>
          createElement(
            'button',
            {
              type: 'button',
              className: 'rounded px-2 py-1 text-sm hover:text-foreground',
              onClick: () =>
                editor.chain().focus().insertContent('18 g / 300 ml').run(),
            },
            '18 g / 300 ml',
          ),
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
    shortTitle: 'VitNode',
    title: 'VitNode Demo',
    twitterSite: '@vitnode',
  },
  navigation: {
    header: [
      { href: '/forum', icon: ChatsIcon, title: 'site.menu.forum' },
      { href: '/blog', icon: NewspaperIcon, title: 'site.menu.blog' },
      { href: '/discover', icon: CompassIcon, title: 'site.menu.discover' },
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
