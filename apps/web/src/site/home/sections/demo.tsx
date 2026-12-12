import { useTranslations } from 'use-intl'

import { AgentCopy, More } from '@/site/home/sections/actions'

export const Brief = ({ task }: { task: string }) => {
  const t = useTranslations('site.home')
  const prompt = `${task} Use the VitNode Content Engine. Show which fields and editorial features you will enable. See https://vitnode.com/docs/content-engine.`
  return (
    <div className="vn-brief-links flex flex-wrap items-center gap-x-6 gap-y-2">
      <AgentCopy key={prompt} task={prompt} />
      <More href="/docs/content-engine">{t('studio.explore')}</More>
    </div>
  )
}
