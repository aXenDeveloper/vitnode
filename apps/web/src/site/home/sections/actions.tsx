import {
  ArrowUpRightIcon,
  CheckIcon,
  CopyIcon,
} from '@phosphor-icons/react/ssr'
import {
  ActionSwapIcon,
  ActionSwapText,
} from '@vitnode/core/components/ui/action-swap'
import { buttonVariants } from '@vitnode/core/components/ui/button'
import { HrefLink } from '@vitnode/core/tanstack/link'
import { cn } from 'cn'
import { type ReactNode, useEffect, useState } from 'react'
import { useTranslations } from 'use-intl'

export const AgentCopy = ({ prompt }: { prompt: string }) => {
  const t = useTranslations('site.home.agent')
  const [result, setResult] = useState<'copied' | 'error' | null>(null)
  useEffect(() => {
    if (result !== 'copied') return
    const timer = window.setTimeout(() => setResult(null), 1500)
    return () => window.clearTimeout(timer)
  }, [result])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt)
      setResult('copied')
    } catch {
      setResult('error')
    }
  }
  return (
    <div className="flex flex-col gap-3">
      <button
        className={cn(buttonVariants({ size: 'lg' }), 'vn-action self-start')}
        onClick={() => void copy()}
        type="button"
      >
        <ActionSwapIcon value={result ?? 'copy'}>
          {result === 'copied' ? (
            <CheckIcon aria-hidden />
          ) : (
            <CopyIcon aria-hidden weight="duotone" />
          )}
        </ActionSwapIcon>
        <span aria-live="polite" className="grid text-center">
          <span aria-hidden className="invisible col-start-1 row-start-1">
            {t('copy_prompt')}
          </span>
          <span aria-hidden className="invisible col-start-1 row-start-1">
            {t('copied')}
          </span>
          <ActionSwapText
            className="col-start-1 row-start-1"
            value={result ?? 'copy'}
          >
            {t(result === 'copied' ? 'copied' : 'copy_prompt')}
          </ActionSwapText>
        </span>
      </button>
      {result === 'error' && (
        <label className="flex flex-col gap-2 text-sm">
          {t('fallback')}
          <textarea
            className="bg-background text-foreground rounded-xl border p-3 text-base"
            onFocus={(event) => event.target.select()}
            readOnly
            rows={5}
            value={prompt}
          />
        </label>
      )}
    </div>
  )
}

export const More = ({
  href,
  children,
}: {
  children: ReactNode
  href: string
}) => (
  <HrefLink
    className="vn-more inline-flex min-h-11 w-fit items-center gap-2 font-medium underline-offset-4 hover:underline"
    href={href}
  >
    {children}
    <ArrowUpRightIcon aria-hidden className="size-4" />
  </HrefLink>
)
