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
  Sparkles,
} from 'lucide-react'
import { useState } from 'react'

import { BlockEyebrow, Layer, Marked, Segmented, Stack } from './parts'

type Tab = 'checks' | 'review' | 'translate'

const CHECKS = [
  'The headline fits the recommended length.',
  'The article has a cover image.',
  'The cover has a description in each language.',
] as const

export const BlogEditorAiDemo = () => {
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
          <BlockEyebrow Icon={Sparkles}>Try the editor</BlockEyebrow>
          <h2 id="blog-editor-demo">
            <Marked mark="You decide." title="AI suggests. {mark}" />
          </h2>
          <p>
            Try a rewrite, fill in a translation or check a story before it goes
            live. Nothing in this demo changes your real articles.
          </p>

          <Link<RegisteredRouter, string, string>
            className={cn(
              buttonVariants({ size: 'lg', variant: 'outline' }),
              'ps-action bg-card w-fit',
            )}
            href="/blog"
          >
            <Eye aria-hidden />
            Read the blog
          </Link>
        </div>

        <div className="ps-sheet flex min-w-0 flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented<Tab>
              className="mk-three-way flex-wrap"
              label="Editorial tool"
              onChange={setTab}
              options={[
                { Icon: ClipboardCheck, label: 'Review', value: 'review' },
                {
                  Icon: Languages,
                  label: 'Translate',
                  value: 'translate',
                },
                {
                  Icon: SearchCheck,
                  label: 'Checks',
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
                    A shorter opening
                  </span>
                  <Badge variant={isApplied ? 'success' : 'secondary'}>
                    {isApplied ? 'Applied' : 'Suggestion'}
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
                    &ldquo;In order to prepare cold brew, it is necessary to
                    leave the coffee in the fridge for twelve hours.&rdquo;
                  </p>
                  <p className="font-medium text-emerald-700 dark:text-emerald-300">
                    &ldquo;For cold brew, steep the coffee in the fridge for
                    twelve hours.&rdquo;
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                <span className="text-muted-foreground text-sm">
                  Your draft, your call.
                </span>
                <ActionSwapButton
                  className="pointer-coarse:min-h-11"
                  items={[
                    {
                      icon: <Check aria-hidden />,
                      id: 'apply',
                      label: 'Apply rewrite',
                    },
                    {
                      icon: <RotateCcw aria-hidden />,
                      id: 'undo',
                      label: 'Undo fix',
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
                    Cold brew season
                  </span>
                  <Badge variant="outline">Saved translations</Badge>
                </div>

                <ul className="grid gap-2 text-sm">
                  <li className="bg-muted/40 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5">
                    <span className="min-w-0 wrap-anywhere">
                      <strong>EN</strong> · Cold brew season
                    </span>
                    <Badge variant="success">Base</Badge>
                  </li>
                  <li className="bg-muted/40 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5">
                    <span className="min-w-0 wrap-anywhere">
                      <strong>PL</strong> ·{' '}
                      {isTranslated ? 'Sezon na cold brew' : 'Missing title'}
                    </span>
                    <Badge variant={isTranslated ? 'success' : 'secondary'}>
                      {isTranslated ? 'Ready' : 'Missing'}
                    </Badge>
                  </li>
                  <li className="bg-muted/40 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5">
                    <span className="min-w-0 wrap-anywhere">
                      <strong>DE</strong> ·{' '}
                      {isTranslated ? 'Cold-Brew-Saison' : 'Original changed'}
                    </span>
                    <Badge variant={isTranslated ? 'success' : 'secondary'}>
                      {isTranslated ? 'Ready' : 'Outdated'}
                    </Badge>
                  </li>
                </ul>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                <span className="text-muted-foreground text-sm">
                  Readers see the saved translation.
                </span>
                <ActionSwapButton
                  className="pointer-coarse:min-h-11"
                  items={[
                    {
                      icon: <RotateCcw aria-hidden />,
                      id: 'simulate',
                      label: 'Simulate edit',
                    },
                    {
                      icon: <Sparkles aria-hidden />,
                      id: 'translate',
                      label: 'Translate',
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
                    Before publishing
                  </span>
                  <Badge variant={isTranslated ? 'success' : 'secondary'}>
                    {isTranslated ? 'Ready' : 'Needs review'}
                  </Badge>
                </div>

                <ul className="grid gap-2 text-sm">
                  {CHECKS.map((label) => (
                    <li
                      className="flex items-start gap-2.5 leading-snug"
                      key={label}
                    >
                      <CheckCircle2
                        aria-hidden
                        className="text-success mt-0.5 size-4 shrink-0"
                      />
                      <span>{label}</span>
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
                    {isTranslated
                      ? 'All translations are up to date.'
                      : 'The Polish title is missing. German needs an update.'}
                  </li>
                </ul>
              </div>

              <p className="text-muted-foreground border-t pt-3 text-sm leading-relaxed">
                {isTranslated
                  ? 'Review the translated titles before scheduling your story.'
                  : 'Open Translate to fill in the missing fields.'}
              </p>
            </Layer>
          </Stack>
        </div>
      </div>
    </section>
  )
}
