import { HeartIcon } from '@phosphor-icons/react/ssr'
import { Link, type RegisteredRouter } from '@tanstack/react-router'
import { LogoVitNode } from '@vitnode/core/components/logo-vitnode'
import {
  TooltipGroup,
  TooltipGroupTrigger,
} from '@vitnode/core/components/ui/tooltip'
import { LegalLinks } from '@vitnode/core/tanstack/legal'
import { useEffect, useRef } from 'react'
import { useTranslations } from 'use-intl'

import { LedgePet } from '@/site/home/illustrations/cat-moments'

import {
  AUTHOR_HANDLE,
  AUTHOR_X_URL,
  LICENSE_URL,
  REPOSITORY_URL,
  SPONSOR_URL,
} from './links'
import { pauseOffscreen } from './pause-offscreen'
import { CanaryPill, GitHubIcon } from './shared'

const COLUMNS = [
  [
    'product',
    [
      ['overview', '/'],
      ['solutions', '/solutions'],
      ['plugins', '/plugins'],
      ['content_engine', '/docs/content-engine'],
      ['admincp', '/docs/dev/plugins/admin'],
    ],
  ],
  [
    'build',
    [
      ['get_started', '/docs/dev/setup'],
      ['documentation', '/docs/dev'],
      ['first_plugin', '/docs/dev/plugins/create'],
      ['deploy_cloud', '/docs/dev/deployments/cloud/vercel'],
    ],
  ],
  [
    'community',
    [
      ['forum', '/forum'],
      ['blog', '/blog'],
      ['discover', '/discover'],
      ['contribute', '/docs/dev/contribution'],
      ['ai_docs', '/llms-full.txt'],
    ],
  ],
] as const

const PROFILES = [
  { name: 'GitHub', href: REPOSITORY_URL },
  {
    name: 'X',
    href: 'https://x.com/VitNode',
    path: 'M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z',
  },
  {
    name: 'LinkedIn',
    href: 'https://www.linkedin.com/company/vitnode-dev',
    path: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z',
  },
  {
    name: 'Facebook',
    href: 'https://www.facebook.com/vitnode',
    path: 'M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z',
  },
]

const Directory = () => {
  const t = useTranslations('site.footer.columns')

  return (
    <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:col-span-3">
      {COLUMNS.map(([group, entries]) => {
        const heading = t(`${group}.title`)

        return (
          <nav
            aria-label={heading}
            className="grid content-start gap-2 last:col-span-full sm:last:col-auto"
            key={group}
          >
            <h2 className="text-base font-semibold text-balance">{heading}</h2>
            <ul className="text-muted-foreground">
              {entries.map(([key, href]) => (
                <li key={href}>
                  <Link<RegisteredRouter, string, string>
                    className="inline-flex min-h-8 items-center pointer-coarse:min-h-11"
                    href={href}
                    target={key === 'ai_docs' ? '_blank' : undefined}
                  >
                    {t(`${group}.${key}`)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )
      })}
    </div>
  )
}

/** Profile icons sharing one tooltip that glides between them. */
const SocialLinks = () => {
  const t = useTranslations('site.footer')

  return (
    <TooltipGroup>
      <nav aria-label={t('social')} className="flex gap-1 lg:-ms-3">
        {PROFILES.map(({ href, name, path }) => (
          <TooltipGroupTrigger
            content={name}
            key={name}
            render={
              <a
                aria-label={name}
                className="text-foreground/75 hover:bg-foreground/5 hover:text-foreground grid size-11 place-items-center rounded-full transition-colors"
                href={href}
                rel="noopener noreferrer"
                target="_blank"
              />
            }
          >
            {path ? (
              <svg
                aria-hidden
                className="size-5"
                fill="currentColor"
                viewBox="0 0 24 24"
              >
                <path d={path} />
              </svg>
            ) : (
              <GitHubIcon className="size-5" />
            )}
          </TooltipGroupTrigger>
        ))}
      </nav>
    </TooltipGroup>
  )
}

export const SiteFooter = () => {
  const t = useTranslations('site.footer')
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    if (ref.current) return pauseOffscreen([ref.current])
  }, [])

  return (
    <footer className="mk-footer text-sm leading-relaxed" ref={ref}>
      <div className="mk-footer-wrap grid gap-8 py-8">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b pb-4">
          <CanaryPill className="dark:text-foreground">
            {t('canary')}
          </CanaryPill>
          <a
            className="flex min-h-11 items-center gap-2 font-medium"
            href={SPONSOR_URL}
            rel="noopener noreferrer"
            target="_blank"
          >
            <HeartIcon
              aria-hidden
              className="size-4 text-rose-500"
              weight="duotone"
            />
            {t('sponsor')}
          </a>
        </div>
        <div className="grid items-center gap-8 lg:grid-cols-5">
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-between lg:col-span-2 lg:flex-col lg:items-start">
            <div className="mk-cat-block mk-footer-signature w-56 sm:w-68">
              <LedgePet />
              <Link aria-label={t('home')} className="block" to="/">
                <LogoVitNode className="h-auto w-full" idPrefix="site-footer" />
              </Link>
            </div>
            <SocialLinks />
          </div>
          <Directory />
        </div>
        <div className="mk-footer-credit text-muted-foreground flex flex-col items-center gap-x-6 border-t pt-4 sm:flex-row sm:flex-wrap sm:justify-between">
          <p>
            {t.rich('made_with_love', {
              author: (chunks) => (
                <a
                  href={AUTHOR_X_URL}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  {chunks}
                </a>
              ),
              heart: () => (
                <span aria-label={t('love')} role="img">
                  ❤️
                </span>
              ),
              name: AUTHOR_HANDLE,
            })}
          </p>
          <nav
            aria-label={t('legal')}
            className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2"
          >
            <LegalLinks />
            <a href={LICENSE_URL} rel="noopener noreferrer" target="_blank">
              {t('license')}
            </a>
          </nav>
          <p>
            {t.rich('powered_by', {
              link: (chunks) => <Link to="/">{chunks}</Link>,
            })}
          </p>
        </div>
      </div>
    </footer>
  )
}
