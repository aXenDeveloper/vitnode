import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@vitnode/core/components/ui/accordion'
import { BookOpen } from 'lucide-react'
import { useState } from 'react'
import { useTranslations } from 'use-intl'

import { HomePet } from '@/site/home/home-pet'
import { More } from '@/site/home/sections/actions'

const questions = [
  'included',
  'developer',
  'open_source',
  'getting_started',
  'plugins',
  'content_engine',
  'ai_build',
  'ai_provider',
] as const

const Title = () => {
  const t = useTranslations('site.home.faq')

  return (
    <div className="vn-copy">
      <span className="vn-kicker">{t('kicker')}</span>
      <h2>
        {t('title')} <span>{t('accent')}</span>
      </h2>
    </div>
  )
}

const Docs = () => {
  const t = useTranslations('site.home.faq')

  return (
    <More href="/docs/dev">
      <BookOpen aria-hidden className="size-4" />
      {t('docs')}
    </More>
  )
}

const TIP_COUNT = 4

const Tabby = () => {
  const t = useTranslations('site.home.faq')
  const [index, setIndex] = useState(0)
  return (
    <div className="flex items-center gap-3">
      <HomePet
        burst={{ key: index, state: 'love' }}
        className="h-24 w-21 shrink-0"
        label={t('tabby_label')}
        onPress={() => setIndex((index + 1) % TIP_COUNT)}
        state={index === 3 ? 'music' : 'thinking'}
      />
      <div
        className="bg-muted text-foreground max-w-60 rounded-2xl rounded-bl-sm px-4 py-3 text-start text-sm leading-relaxed"
        role="status"
      >
        <span className="vn-in block" key={index}>
          {t(`tips.${index}`)}
        </span>
      </div>
    </div>
  )
}

export const Index = () => {
  const t = useTranslations('site.home.faq.items')

  return (
    <div className="vn-wrap vn-split vn-index">
      <div className="flex flex-col items-start gap-6">
        <Title />
        <Tabby />
        <Docs />
      </div>
      <Accordion defaultValue={[questions[0]]}>
        {questions.map((id) => (
          <AccordionItem key={id} value={id}>
            <AccordionTrigger className="min-h-16 cursor-pointer items-center gap-4 text-start text-base leading-relaxed font-medium sm:text-lg">
              {t(`${id}.question`)}
            </AccordionTrigger>
            <AccordionContent className="pr-6 pb-3 text-base">
              <p>{t(`${id}.answer`)}</p>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </div>
  )
}
