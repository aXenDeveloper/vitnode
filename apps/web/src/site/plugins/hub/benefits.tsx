import { ActionSwapButton } from '@vitnode/core/components/ui/action-swap'
import { ArrowCounterClockwiseIcon } from '@vitnode/core/icons/arrow-counter-clockwise'
import { ArrowUpRightIcon } from '@vitnode/core/icons/arrow-up-right'
import { LockKeyIcon } from '@vitnode/core/icons/lock-key'
import { TranslateIcon } from '@vitnode/core/icons/translate'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import { HomePet } from '@/site/home/home-pet'

export const HubBenefits = () => {
  const t = useTranslations('site.plugins.hub.benefits')
  const [locked, setLocked] = useState(true)
  const [translated, setTranslated] = useState(false)
  return (
    <section
      aria-labelledby="benefits-title"
      className="ps-wrap ps-split"
      id="benefits"
    >
      <div className="ps-copy">
        <h2 id="benefits-title">{t('title')}</h2>
        <p>{t('lead')}</p>
        <a className="ps-link" href="/docs/dev/plugins/create">
          {t('guide')} <ArrowUpRightIcon aria-hidden />
        </a>
      </div>
      <article className="ps-sheet grid gap-5">
        <header className="flex items-center gap-3">
          <HomePet className="h-14 w-12" state="coffee" />
          <div>
            <strong>Kiti</strong>
            <p
              aria-live="polite"
              className="text-muted-foreground text-sm leading-relaxed"
            >
              {t(locked ? 'members' : 'everyone')}
            </p>
          </div>
        </header>
        <div className="grid gap-2">
          <p
            aria-live="polite"
            className="text-xl font-medium leading-relaxed"
            lang={t(translated ? 'post.translated_lang' : 'post.original_lang')}
          >
            {t(translated ? 'post.translated' : 'post.original')}
          </p>
          <ActionSwapButton
            className="ps-link cursor-pointer"
            items={[
              {
                id: 'original',
                icon: <TranslateIcon aria-hidden />,
                label: t('translate'),
              },
              {
                id: 'translated',
                icon: <ArrowCounterClockwiseIcon aria-hidden />,
                label: t('show_original'),
              },
            ]}
            onValueChange={(value) => setTranslated(value === 'translated')}
            variant="ghost"
          />
        </div>
        <button
          aria-checked={locked}
          className="ps-toggle border-t"
          onClick={() => setLocked(!locked)}
          role="switch"
          type="button"
        >
          <LockKeyIcon aria-hidden className="size-4" />
          {t('members_only')}
          <span aria-hidden />
        </button>
      </article>
    </section>
  )
}
