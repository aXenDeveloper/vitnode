import { Link, type RegisteredRouter } from '@tanstack/react-router'
import { ActionSwapButton } from '@vitnode/core/components/ui/action-swap'
import { Badge } from '@vitnode/core/components/ui/badge'
import { buttonVariants } from '@vitnode/core/components/ui/button'
import { cn } from 'cn'
import {
  Check,
  CheckCircle2,
  CircleAlert,
  ClipboardCheck,
  Eye,
  Languages,
  RotateCcw,
  SearchCheck,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import { Layer, Segmented, Stack } from './parts'

type Tab = 'checks' | 'review' | 'translate'

const CHECKS = ['headline', 'cover', 'alt'] as const

export const BlogEditorAiDemo = () => {
  const t = useTranslations('site.plugins.page.editor')
  const [tab, setTab] = useState<Tab>('review')
  const [isApplied, setIsApplied] = useState(false)
  const [isTranslated, setIsTranslated] = useState(false)
  const TranslationIcon = isTranslated ? CheckCircle2 : CircleAlert

  return (
    <section
      aria-labelledby="blog-editor-demo"
      className="ps-build"
      id="try-editor"
    >
      <div className="ps-wrap ps-split">
        <div className="ps-copy">
          <h2 id="blog-editor-demo">{t('title')}</h2>
          <p>{t('lead')}</p>

          <Link<RegisteredRouter, string, string>
            className={cn(
              buttonVariants({ size: 'lg', variant: 'outline' }),
              'ps-action bg-card w-fit',
            )}
            href="/blog"
          >
            <Eye aria-hidden />
            {t('read_blog')}
          </Link>
        </div>

        <div className="ps-sheet flex min-w-0 flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented<Tab>
              className="mk-three-way flex-wrap"
              label={t('tools')}
              onChange={setTab}
              options={[
                {
                  Icon: ClipboardCheck,
                  label: t('tabs.review'),
                  value: 'review',
                },
                {
                  Icon: Languages,
                  label: t('tabs.translate'),
                  value: 'translate',
                },
                {
                  Icon: SearchCheck,
                  label: t('tabs.checks'),
                  value: 'checks',
                },
              ]}
              value={tab}
            />
          </div>

          <Stack className="min-h-64">
            <Layer
              className="flex flex-col justify-between gap-4"
              shown={tab === 'review'}
            >
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">
                    {t('review.title')}
                  </span>
                  <Badge variant={isApplied ? 'success' : 'secondary'}>
                    {t(isApplied ? 'review.applied' : 'review.suggestion')}
                  </Badge>
                </div>

                <div className="bg-muted/40 flex flex-col gap-2.5 rounded-2xl border p-4 text-sm leading-relaxed">
                  <p
                    className={cn(
                      isApplied
                        ? 'text-muted-foreground line-through'
                        : 'text-foreground',
                    )}
                  >
                    {t('review.before')}
                  </p>
                  <p className="font-medium text-emerald-700 dark:text-emerald-300">
                    {t('review.after')}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                <span className="text-muted-foreground text-sm">
                  {t('review.note')}
                </span>
                <ActionSwapButton
                  className="pointer-coarse:min-h-11"
                  items={[
                    {
                      icon: <Check aria-hidden />,
                      id: 'apply',
                      label: t('review.apply'),
                    },
                    {
                      icon: <RotateCcw aria-hidden />,
                      id: 'undo',
                      label: t('review.undo'),
                    },
                  ]}
                  onValueChange={(id) => {
                    setIsApplied(id === 'undo')
                  }}
                  size="sm"
                  value={isApplied ? 'undo' : 'apply'}
                  variant={isApplied ? 'outline' : 'default'}
                />
              </div>
            </Layer>

            <Layer
              className="flex flex-col justify-between gap-4"
              shown={tab === 'translate'}
            >
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">
                    {t('translate.title')}
                  </span>
                  <Badge variant="outline">{t('translate.saved')}</Badge>
                </div>

                <ul className="grid gap-2 text-sm">
                  <li className="bg-muted/40 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5">
                    <span className="min-w-0 wrap-anywhere">
                      <strong>EN</strong> · Cold brew season
                    </span>
                    <Badge variant="success">{t('translate.base')}</Badge>
                  </li>
                  <li className="bg-muted/40 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5">
                    <span className="min-w-0 wrap-anywhere">
                      <strong>PL</strong> ·{' '}
                      {isTranslated
                        ? 'Sezon na cold brew'
                        : t('translate.missing_title')}
                    </span>
                    <Badge variant={isTranslated ? 'success' : 'secondary'}>
                      {t(
                        isTranslated ? 'translate.ready' : 'translate.missing',
                      )}
                    </Badge>
                  </li>
                  <li className="bg-muted/40 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5">
                    <span className="min-w-0 wrap-anywhere">
                      <strong>DE</strong> ·{' '}
                      {isTranslated
                        ? 'Cold-Brew-Saison'
                        : t('translate.changed')}
                    </span>
                    <Badge variant={isTranslated ? 'success' : 'secondary'}>
                      {t(
                        isTranslated ? 'translate.ready' : 'translate.outdated',
                      )}
                    </Badge>
                  </li>
                </ul>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                <span className="text-muted-foreground text-sm">
                  {t('translate.note')}
                </span>
                <ActionSwapButton
                  className="pointer-coarse:min-h-11"
                  items={[
                    {
                      icon: <RotateCcw aria-hidden />,
                      id: 'simulate',
                      label: t('translate.simulate'),
                    },
                    {
                      icon: <Languages aria-hidden />,
                      id: 'translate',
                      label: t('translate.run'),
                    },
                  ]}
                  onValueChange={(id) => {
                    setIsTranslated(id === 'simulate')
                  }}
                  size="sm"
                  value={isTranslated ? 'simulate' : 'translate'}
                  variant={isTranslated ? 'outline' : 'default'}
                />
              </div>
            </Layer>

            <Layer
              className="flex flex-col justify-between gap-4"
              shown={tab === 'checks'}
            >
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">
                    {t('checks.title')}
                  </span>
                  <Badge variant={isTranslated ? 'success' : 'secondary'}>
                    {t(
                      isTranslated ? 'translate.ready' : 'checks.needs_review',
                    )}
                  </Badge>
                </div>

                <ul className="grid gap-2 text-sm">
                  {CHECKS.map((check) => (
                    <li
                      className="flex items-start gap-2.5 leading-snug"
                      key={check}
                    >
                      <CheckCircle2
                        aria-hidden
                        className="text-success mt-0.5 size-4 shrink-0"
                      />
                      <span>{t(`checks.${check}`)}</span>
                    </li>
                  ))}
                  <li className="flex items-start gap-2.5 leading-snug">
                    <TranslationIcon
                      aria-hidden
                      className={cn(
                        'mt-0.5 size-4 shrink-0',
                        isTranslated ? 'text-success' : 'text-warn',
                      )}
                    />
                    {t(isTranslated ? 'checks.up_to_date' : 'checks.stale')}
                  </li>
                </ul>
              </div>

              <p className="text-muted-foreground border-t pt-3 text-sm leading-relaxed">
                {t(
                  isTranslated ? 'checks.next_review' : 'checks.next_translate',
                )}
              </p>
            </Layer>
          </Stack>
        </div>
      </div>
    </section>
  )
}
