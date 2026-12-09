import { Link, type RegisteredRouter } from '@tanstack/react-router'
import { LogoVitNodeBrand } from '@vitnode/core/components/logo-vitnode'
import { Heart } from 'lucide-react'
import { useTranslations } from 'use-intl'

import {
  AUTHOR_NAME,
  AUTHOR_URL,
  LICENSE_URL,
  REPOSITORY_URL,
  SPONSOR_URL,
} from './links'
import { CanaryPill, GitHubIcon } from './shared'

interface FooterLink {
  href: string
  /** A key under `site.footer.columns.<column>`. */
  label: string
  target?: React.HTMLAttributeAnchorTarget
}

const COLUMNS: {
  id: 'build' | 'community' | 'product'
  links: FooterLink[]
}[] = [
  {
    id: 'product',
    links: [
      { href: '/', label: 'overview' },
      { href: '/solutions', label: 'solutions' },
      { href: '/plugins', label: 'plugins' },
      { href: '/docs/content-engine', label: 'content_engine' },
      { href: '/docs/dev/plugins/admin', label: 'admincp' },
    ],
  },
  {
    id: 'build',
    links: [
      { href: '/docs/dev/setup', label: 'get_started' },
      { href: '/docs/dev', label: 'documentation' },
      { href: '/docs/guides/first-plugin', label: 'first_plugin' },
      { href: '/docs/dev/deployments/cloud/vercel', label: 'deploy_cloud' },
    ],
  },
  {
    id: 'community',
    links: [
      { href: '/forum', label: 'forum' },
      { href: '/blog', label: 'blog' },
      { href: '/discover', label: 'discover' },
      { href: '/docs/dev/contribution', label: 'contribute' },
      { href: '/llms-full.txt', label: 'ai_docs', target: '_blank' },
    ],
  },
]

// On touch screens each link grows to a 44px row, so the stacked links are easy
// to hit and never overlap; the desktop spacing stays as it is.
const TOUCH_ROW =
  'pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'

const LINK = `text-muted-foreground hover:text-foreground w-fit text-sm underline-offset-4 transition-colors hover:underline ${TOUCH_ROW}`

const META_LINK = `${LINK} inline-flex items-center gap-2 font-medium`

const Hairline = () => (
  <span
    aria-hidden
    className="via-border h-px bg-linear-to-r from-transparent to-transparent"
  />
)

export const SiteFooter = () => {
  const t = useTranslations('site.footer')

  return (
    <footer className="mk-footer">
      <div className="container mx-auto flex flex-col gap-10 px-4 pb-12 sm:px-6 sm:pb-16">
        <span className="mk-footer-rule flex flex-col pb-2 sm:pb-6">
          <Hairline />
        </span>
        <div className="grid gap-10 lg:grid-cols-5">
          <div className="flex flex-col gap-4 lg:col-span-2">
            <Link
              aria-label={t('home')}
              className="relative w-fit pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-1.25"
              to="/"
            >
              <LogoVitNodeBrand />
            </Link>
            <p className="text-muted-foreground max-w-xs text-sm leading-relaxed text-pretty">
              {t('tagline')}
            </p>
            <CanaryPill>{t('canary')}</CanaryPill>
            <a
              className={META_LINK}
              href={REPOSITORY_URL}
              rel="noopener noreferrer"
              target="_blank"
            >
              <GitHubIcon /> {t('github')}
            </a>
            <a
              className={META_LINK}
              href={SPONSOR_URL}
              rel="noopener noreferrer"
              target="_blank"
            >
              <Heart aria-hidden className="size-4" /> {t('sponsor')}
            </a>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-3">
            {COLUMNS.map(({ id, links }) => (
              <nav
                aria-label={t(`columns.${id}.title`)}
                className="flex flex-col gap-3"
                key={id}
              >
                <h2 className="text-sm font-semibold">
                  {t(`columns.${id}.title`)}
                </h2>
                <ul className="flex flex-col gap-2 pointer-coarse:gap-0">
                  {links.map(({ href, label, target }) => (
                    <li key={href}>
                      <Link<RegisteredRouter, string, string>
                        className={LINK}
                        href={href}
                        rel={
                          target === '_blank'
                            ? 'noopener noreferrer'
                            : undefined
                        }
                        target={target}
                      >
                        {t(`columns.${id}.${label}`)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>

        <Hairline />

        <div className="text-muted-foreground flex flex-col gap-3 text-xs sm:flex-row sm:items-center sm:justify-between">
          <p>
            {t.rich('made_by', {
              author: (chunks) => (
                <a
                  className="hover:text-foreground font-medium underline-offset-4 hover:underline"
                  href={AUTHOR_URL}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  {chunks}
                </a>
              ),
              name: AUTHOR_NAME,
            })}
          </p>
          <a
            className={`hover:text-foreground w-fit font-medium underline-offset-4 hover:underline ${TOUCH_ROW}`}
            href={LICENSE_URL}
            rel="noopener noreferrer"
            target="_blank"
          >
            {t('license')}
          </a>
          <p>{t('licence_fees')}</p>
        </div>
      </div>
    </footer>
  )
}
