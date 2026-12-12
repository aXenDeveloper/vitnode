import type { ReactNode } from 'react'

import { useTranslations } from 'use-intl'

import { AI_PROVIDERS } from '@/site/home/ai-features'
import { AgentCopy, More } from '@/site/home/sections/actions'

const providers = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Google Gemini',
}

export const Lead = ({
  kicker,
  title,
  accent,
  children,
}: {
  accent: string
  children: ReactNode
  kicker: string
  title: string
}) => (
  <div className="vn-copy">
    <span className="vn-kicker">{kicker}</span>
    <h2>
      {title} <span>{accent}</span>
    </h2>
    <p>{children}</p>
  </div>
)

export const Brief = ({ task, ai = false }: { ai?: boolean; task: string }) => {
  const t = useTranslations('site.home')
  const prompt = ai
    ? `${task} Register a managed AI action. Check role permissions, enforce the budget, and require human review. See https://vitnode.com/docs/dev/ai/actions.`
    : `${task} Use the VitNode Content Engine. Show which fields and editorial features you will enable. See https://vitnode.com/docs/content-engine.`
  return (
    <div className="vn-brief-links flex flex-wrap items-center gap-x-6 gap-y-2">
      <AgentCopy key={prompt} task={prompt} />
      <More href={ai ? '/docs/dev/ai/actions' : '/docs/content-engine'}>
        {ai ? t('ai.explore') : t('studio.explore')}
      </More>
    </div>
  )
}

export const Providers = () => {
  const t = useTranslations('site.home.ai')

  return (
    <ul aria-label={t('providers_label')} className="flex flex-wrap gap-4">
      {AI_PROVIDERS.map(({ key, logo }) => (
        <li className="flex items-center gap-2 text-sm font-medium" key={key}>
          <img
            alt=""
            className={key === 'gemini' ? '' : 'dark:invert'}
            height="22"
            loading="lazy"
            src={logo}
            width="22"
          />
          {providers[key]}
        </li>
      ))}
    </ul>
  )
}
