import { GlobeIcon, TranslateIcon } from '@phosphor-icons/react/ssr'
import { Badge } from '@vitnode/core/components/ui/badge'
import { Card } from '@vitnode/core/components/ui/card'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import type { LanguageDemo, LanguageVariant } from './types'

import { Layer, Segmented, Stack } from './parts'

const HOST = 'yourcommunity.com'

/** Show original, pressed while the original is shown instead of the translation. */
const ToggleOriginal = ({
  isOriginal,
  onToggle,
}: {
  isOriginal: boolean
  onToggle: () => void
}) => {
  const t = useTranslations('site.plugins.page.languages')
  return (
    <button
      aria-pressed={isOriginal}
      className="text-primary relative inline cursor-pointer font-medium whitespace-nowrap underline-offset-4 hover:underline aria-pressed:underline pointer-coarse:after:absolute pointer-coarse:after:-inset-x-2 pointer-coarse:after:-inset-y-3.5"
      onClick={onToggle}
      type="button"
    >
      {t('show_original')}
    </button>
  )
}

/** The reply in the language picked, or in the original with Show original on. */
const Reply = ({
  demo,
  index,
  isOriginal,
  onToggle,
}: {
  demo: LanguageDemo
  index: number
  isOriginal: boolean
  onToggle: () => void
}) => {
  const t = useTranslations('site.plugins.page.languages')
  const [{ label: language }] = demo.variants
  const isTranslated = index > 0
  const shown = isTranslated && !isOriginal ? index : 0

  return (
    <Card className="flex-1 gap-3 p-4 2xl:p-5 2xl:text-base" size="sm">
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden
          className="bg-primary text-primary-foreground flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
        >
          {demo.byline.charAt(0)}
        </span>
        <span className="truncate text-sm font-semibold">{demo.byline}</span>
        <span className="text-muted-foreground shrink-0 text-xs">
          {t('time')}
        </span>
      </div>
      <Stack className="leading-relaxed">
        {demo.variants.map((variant, at) => (
          <Layer
            as="div"
            key={variant.code}
            lang={variant.code}
            shown={shown === at}
          >
            {variant.text}
          </Layer>
        ))}
      </Stack>
      <div className="text-muted-foreground mt-auto flex min-w-0 items-start gap-1.5 text-xs leading-relaxed">
        <TranslateIcon
          aria-hidden
          className="mt-1 size-3.5 shrink-0"
          weight="duotone"
        />
        <Stack as="span" className="min-w-0 flex-1">
          <Layer as="span" shown={!isTranslated}>
            {t('written', { language })}
          </Layer>
          {/* One button for both states, so a press never hides the focused one. */}
          <Layer as="span" shown={isTranslated}>
            {t(isOriginal ? 'original' : 'translated', { language })} ·{' '}
            <ToggleOriginal isOriginal={isOriginal} onToggle={onToggle} />
          </Layer>
          {/* Keeps the height of the longer line. */}
          <Layer as="span" className="font-medium" shown={false}>
            {t(isOriginal ? 'translated' : 'original', { language })} ·{' '}
            {t('show_original')}
          </Layer>
        </Stack>
      </div>
    </Card>
  )
}

/** The article in the language picked: its own title and its own address. */
const Article = ({ demo, index }: { demo: LanguageDemo; index: number }) => {
  const t = useTranslations('site.plugins.page.languages')
  return (
    <Card className="flex-1 gap-0 py-0" size="sm">
      <div className="bg-muted/60 flex min-h-10 items-center gap-2 border-b px-3 py-2">
        <GlobeIcon
          aria-hidden
          className="text-muted-foreground size-3.5 shrink-0"
          weight="duotone"
        />
        <Stack className="min-w-0 flex-1 font-mono text-xs">
          {demo.variants.map((variant, at) => (
            <Layer
              className="leading-relaxed wrap-anywhere"
              key={variant.code}
              shown={index === at}
            >
              <span className="text-muted-foreground">{HOST}</span>
              {variant.path}
            </Layer>
          ))}
        </Stack>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4 2xl:p-5">
        <p className="text-muted-foreground text-xs font-medium">
          {demo.byline}
        </p>
        <Stack className="text-lg leading-snug font-semibold tracking-tight text-balance 2xl:text-xl">
          {demo.variants.map((variant, at) => (
            <Layer key={variant.code} lang={variant.code} shown={index === at}>
              {variant.text}
            </Layer>
          ))}
        </Stack>
        {demo.variants.some((variant) => variant.excerpt) ? (
          <Stack className="text-muted-foreground hidden text-sm leading-relaxed 2xl:grid">
            {demo.variants.map((variant, at) => (
              <Layer
                key={variant.code}
                lang={variant.code}
                shown={index === at}
              >
                {variant.excerpt}
              </Layer>
            ))}
          </Stack>
        ) : null}
        <Stack className="mt-auto">
          {demo.variants.map((variant, at) => (
            <Layer
              className="flex flex-wrap items-center gap-2"
              key={variant.code}
              shown={index === at}
            >
              <Badge className="font-mono" variant="outline">
                hreflang="{variant.code}"
              </Badge>
              <span className="text-muted-foreground text-xs">
                {t(at === 0 ? 'default' : 'own_address')}
              </span>
            </Layer>
          ))}
        </Stack>
      </div>
    </Card>
  )
}

/**
 * The live language card of a pair card: a switch over a reply or an article
 * built from the app's own card, and a line under it. Every language is laid
 * on the same cell, so the card keeps one size whichever is picked; given
 * more height than it needs, the reply or article grows to fill it.
 */
export const LanguageCard = ({ demo }: { demo: LanguageDemo }) => {
  const [code, setCode] = useState<LanguageVariant['code']>(
    demo.variants[1].code,
  )
  const [isOriginal, setIsOriginal] = useState(false)
  const index = demo.variants.findIndex((variant) => variant.code === code)

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Segmented
        className="self-start"
        label={demo.switchLabel}
        onChange={(next) => {
          setCode(next)
          setIsOriginal(false)
        }}
        options={demo.variants.map((variant) => ({
          label: variant.label,
          lang: variant.code,
          value: variant.code,
        }))}
        value={code}
      />
      <div aria-live="polite" className="flex flex-1 flex-col">
        {demo.kind === 'reply' ? (
          <Reply
            demo={demo}
            index={index}
            isOriginal={isOriginal}
            onToggle={() => {
              setIsOriginal((value) => !value)
            }}
          />
        ) : (
          <Article demo={demo} index={index} />
        )}
      </div>
      <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
        {demo.note}
      </p>
    </div>
  )
}
