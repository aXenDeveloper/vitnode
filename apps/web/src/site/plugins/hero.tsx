import type { ReactNode } from 'react'

import { Backdrop, StoryHero } from '@/site/marketing/backdrop'

import type { PluginSlug } from './slugs'

import { Assembly, Newsroom, Town } from './scenes'

const scenes = { plugins: Assembly, forum: Town, blog: Newsroom }

export const PluginHero = ({
  slug,
  lines,
  lead,
  children,
}: {
  children: ReactNode
  lead: string
  lines: readonly [string, string]
  slug: 'plugins' | PluginSlug
}) => {
  const Scene = scenes[slug]
  return (
    <StoryHero
      lead={lead}
      scene={
        <Backdrop>
          <Scene />
        </Backdrop>
      }
      title={lines}
    >
      {children}
    </StoryHero>
  )
}
