import { buttonVariants } from '@vitnode/core/components/ui/button'
import { cn } from 'cn'
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Check,
  Copy,
  Images,
} from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useTranslations } from 'use-intl'

import {
  AUTHOR_AVATAR_URL,
  AUTHOR_HANDLE,
  AUTHOR_X_URL,
} from '@/site/marketing/links'

export const Actions = () => {
  const t = useTranslations('site.home.hero')

  return (
    <div className="vn-actions flex flex-wrap items-center gap-3">
      <a
        className={cn(buttonVariants({ size: 'lg' }), 'vn-action')}
        href="/docs/dev/setup"
      >
        <ArrowRight aria-hidden />
        {t('start')}
      </a>
      <a
        className={cn(
          buttonVariants({ size: 'lg', variant: 'outline' }),
          'vn-action bg-card text-card-foreground',
        )}
        href="#screens"
      >
        <Images aria-hidden />
        {t('see_app')}
      </a>
    </div>
  )
}

/** The maker's credit under the hero buttons, linking to their X profile. */
export const Byline = () => {
  const t = useTranslations('site.home.hero')

  return (
    <a
      className="vn-author text-muted-foreground hover:text-foreground flex min-h-11 items-center gap-2 px-2 text-sm"
      href={AUTHOR_X_URL}
      rel="noopener noreferrer"
      target="_blank"
    >
      <img
        alt=""
        className="size-6 shrink-0 rounded-full"
        height={24}
        src={AUTHOR_AVATAR_URL}
        width={24}
      />
      <span>
        {t.rich('made_by', {
          author: (chunks) => (
            <strong className="text-foreground font-semibold">{chunks}</strong>
          ),
          name: AUTHOR_HANDLE,
        })}
      </span>
      <BadgeCheck aria-hidden className="text-primary size-4 shrink-0" />
    </a>
  )
}

export const AgentCopy = ({ task }: { task: string }) => {
  const t = useTranslations('site.home.agent')
  const [result, setResult] = useState<'copied' | 'error' | null>(null)
  const prompt = `Read https://vitnode.com/llms-full.txt and the project AGENTS.md. If needed, create a VitNode app with create-vitnode-app@canary and Turborepo enabled. Follow https://vitnode.com/docs/dev/plugins/create. ${task} Reuse VitNode accounts and permissions. Show me your plan before editing. Run the app locally and explain how to verify the result.`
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
        {result === 'copied' ? <Check aria-hidden /> : <Copy aria-hidden />}
        <span aria-live="polite" className="grid text-center">
          <span
            className={cn(
              'col-start-1 row-start-1',
              result === 'copied' && 'invisible',
            )}
          >
            {t('copy_prompt')}
          </span>
          {result === 'copied' && (
            <span className="col-start-1 row-start-1">{t('copied')}</span>
          )}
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
  <a
    className="vn-more inline-flex min-h-11 w-fit items-center gap-2 font-medium underline-offset-4 hover:underline"
    href={href}
  >
    {children}
    <ArrowUpRight aria-hidden className="size-4" />
  </a>
)
