import {
  BookOpenIcon,
  GithubLogoIcon,
  GlobeIcon,
  PuzzlePieceIcon,
} from '@phosphor-icons/react/ssr'
import { LogoVitNode } from '@vitnode/core/components/logo-vitnode'
import {
  VITNODE_DOCS_URL,
  VITNODE_WEBSITE_URL,
} from '@vitnode/core/lib/docs-links'
import { useLocale } from '@vitnode/core/tanstack/i18n'
import { cn } from 'cn'
import { useTranslations } from 'use-intl'

import { vitNodeConfig } from '@/vitnode.config'

const GITHUB_URL = 'https://github.com/aXenDeveloper/vitnode'

// vitnode.com has the same languages and prefixes. Its docs are English only.
const useWebsiteUrl = () => {
  const locale = useLocale()

  return locale === vitNodeConfig.i18n.defaultLocale
    ? VITNODE_WEBSITE_URL
    : `${VITNODE_WEBSITE_URL}${locale}/`
}

export const VitNodeMark = ({ className }: { className?: string }) => {
  const t = useTranslations('site.demo.links')

  return (
    <a
      aria-label={t('website')}
      className={cn(
        'rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4',
        className,
      )}
      href={useWebsiteUrl()}
      rel="noopener"
      target="_blank"
    >
      <LogoVitNode aria-hidden className="size-12 lg:size-14" small />
    </a>
  )
}

export const VitNodeLinks = ({ className }: { className?: string }) => {
  const t = useTranslations('site.demo.links')
  const website = useWebsiteUrl()
  const links = [
    { Icon: GlobeIcon, href: website, name: 'website' },
    { Icon: BookOpenIcon, href: VITNODE_DOCS_URL, name: 'docs' },
    { Icon: PuzzlePieceIcon, href: `${website}plugins`, name: 'plugins' },
    { Icon: GithubLogoIcon, href: GITHUB_URL, name: 'github' },
  ] as const

  return (
    <nav
      aria-label={t('label')}
      className={cn(
        'grid grid-cols-[auto_auto] gap-x-5 sm:flex sm:flex-wrap sm:items-center',
        className,
      )}
    >
      {links.map(({ Icon, href, name }) => (
        <a
          key={name}
          className="text-muted-foreground hover:text-foreground flex min-h-8 items-center gap-1.5 text-sm underline-offset-4 transition-colors hover:underline pointer-coarse:min-h-11"
          href={href}
          rel="noopener"
          target="_blank"
        >
          <Icon aria-hidden weight="duotone" className="size-4" />
          {t(name)}
        </a>
      ))}
    </nav>
  )
}
