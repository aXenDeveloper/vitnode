import { Link } from '@tanstack/react-router'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@vitnode/core/components/ui/accordion'
import { BookOpen, Bot } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslations } from 'use-intl'

import { ReaderHeadline } from '@/site/home/illustrations/cat-moments'
import { REPOSITORY_URL } from '@/site/marketing/links'
import { GitHubIcon, MarketingSection } from '@/site/marketing/shared'

const FAQ_ITEMS = [
  'what',
  'ready',
  'non_dev',
  'hosting',
  'plugins',
  'languages',
  'ai',
  'catch',
] as const

/** Answers open on load. Replaced, never mutated, so one instance is shared. */
const OPEN_ON_LOAD: ReadonlySet<unknown> = new Set([FAQ_ITEMS[0]])

const LINK = 'text-primary font-medium underline-offset-4 hover:underline'

/** A row under the headline: where to go when the answer is not in the list. */
const HELP_LINK =
  'text-muted-foreground hover:text-foreground relative flex w-fit items-center gap-2 text-sm underline-offset-4 transition-[color] duration-150 hover:underline pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2 [&_svg]:size-4.5 [&_svg]:shrink-0'

const plainText = (chunks: string) => chunks

export const FaqSection = () => {
  const t = useTranslations('site.home.faq')
  // Tabby reads the headline, and cheers each time the visitor opens an answer.
  const open = useRef(OPEN_ON_LOAD)
  const [found, setFound] = useState(0)

  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ_ITEMS.map((key) => ({
      '@type': 'Question',
      acceptedAnswer: {
        '@type': 'Answer',
        text: t.markup(`items.${key}.answer`, {
          code: plainText,
          create: plainText,
          setup: plainText,
        }),
      },
      name: t(`items.${key}.question`),
    })),
  }

  return (
    <MarketingSection
      className="lg:grid lg:grid-cols-2 lg:gap-16"
      id="faq"
      labelledBy="faq-title"
    >
      {/* Stays in view on wide screens while the answers beside it open and close. */}
      <div className="flex flex-col gap-6 lg:sticky lg:top-24 lg:self-start">
        <ReaderHeadline
          burst={{ key: found, state: 'celebrate' }}
          eyebrow={t('eyebrow')}
          id="faq-title"
          title={t.markup('title', {
            mark: (chunks) => `<mark>${chunks}</mark>`,
          })}
        />
        <p className="text-muted-foreground font-book max-w-lg text-lg leading-relaxed text-pretty">
          {t('desc')}
        </p>
        <ul className="flex flex-col gap-3">
          <li>
            <Link className={HELP_LINK} params={{ _splat: 'dev' }} to="/docs/$">
              <BookOpen aria-hidden />
              {t('links.docs')}
            </Link>
          </li>
          <li>
            <a
              className={HELP_LINK}
              href={`${REPOSITORY_URL}/issues`}
              rel="noopener noreferrer"
              target="_blank"
            >
              <GitHubIcon />
              {t('links.github')}
            </a>
          </li>
          <li>
            <a
              className={HELP_LINK}
              href="/llms-full.txt"
              rel="noopener noreferrer"
              target="_blank"
            >
              <Bot aria-hidden />
              {t('links.ai')}
            </a>
          </li>
        </ul>
      </div>

      <Accordion
        defaultValue={[FAQ_ITEMS[0]]}
        hiddenUntilFound
        onValueChange={(value: unknown[]) => {
          if (value.some((item) => !open.current.has(item))) {
            setFound((count) => count + 1)
          }

          open.current = new Set(value)
        }}
      >
        {FAQ_ITEMS.map((key) => (
          <AccordionItem key={key} value={key}>
            <AccordionTrigger className="cursor-pointer touch-manipulation gap-4 py-5 text-base underline-offset-4 hover:underline **:data-[slot=accordion-trigger-icon]:mt-0.5 **:data-[slot=accordion-trigger-icon]:size-5">
              <span className="flex-1 text-pretty">
                {t(`items.${key}.question`)}
              </span>
            </AccordionTrigger>
            <AccordionContent className="ease-fluid text-muted-foreground max-w-prose pe-9 pb-5 text-base leading-relaxed text-pretty transition-[opacity,translate] delay-75 duration-300 in-data-ending-style:opacity-0 in-data-ending-style:delay-0 in-data-ending-style:duration-150 in-data-starting-style:translate-y-2 in-data-starting-style:opacity-0 motion-reduce:transition-none">
              <p>
                {t.rich(`items.${key}.answer`, {
                  code: (chunks) => (
                    <code className="bg-muted text-foreground rounded px-1 py-0.5 font-mono text-sm">
                      {chunks}
                    </code>
                  ),
                  create: (chunks) => (
                    <Link
                      className={LINK}
                      params={{ _splat: 'dev/plugins/create' }}
                      to="/docs/$"
                    >
                      {chunks}
                    </Link>
                  ),
                  setup: (chunks) => (
                    <Link
                      className={LINK}
                      params={{ _splat: 'dev/setup' }}
                      to="/docs/$"
                    >
                      {chunks}
                    </Link>
                  ),
                })}
              </p>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>

      <script
        // oxlint-disable-next-line react/no-danger
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replaceAll('<', '\\u003c'),
        }}
        type="application/ld+json"
      />
    </MarketingSection>
  )
}
