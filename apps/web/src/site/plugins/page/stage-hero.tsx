import { Link, type RegisteredRouter } from '@tanstack/react-router'
import { buttonVariants } from '@vitnode/core/components/ui/button'
import { cn } from 'cn'
import { Eye, Terminal } from 'lucide-react'
import { useEffect } from 'react'

import type { PluginEntry } from '@/site/plugins/catalog'

import {
  BUTTON,
  Eyebrow,
  headingMark,
  staggerStyle,
} from '@/site/marketing/shared'

import type { PluginPageContent } from './types'

import { Collage, useLean } from './collage'

const INTRO_KEY = 'vitnode-plugin-intro'

const INTRO_SCRIPT = `try{if(sessionStorage.getItem('${INTRO_KEY}'))document.documentElement.dataset.pluginSeen=''}catch{}`

/**
 * The entrance plays once per session, on whichever plugin page comes first.
 * The script above marks a later visit before paint; this marks the visit
 * once the entrance is over, so a client-side move to the other plugin skips it.
 */
const useIntroOnce = () => {
  useEffect(() => {
    try {
      sessionStorage.setItem(INTRO_KEY, '1')
    } catch {
      return
    }

    const timer = window.setTimeout(() => {
      document.documentElement.dataset.pluginSeen = ''
    }, 1500)

    return () => {
      window.clearTimeout(timer)
    }
  }, [])
}

/**
 * The header: the words in the middle, and under them a stage as wide as the
 * page with the plugin's pieces spread across it. The headline's two lines
 * rise out of a mask and the stage arrives whole; on a device with a mouse
 * the pieces lean after the pointer and the one under it comes forward.
 */
export const StageHero = ({
  content,
  plugin,
}: {
  content: PluginPageContent
  plugin: PluginEntry
}) => {
  const lean = useLean<HTMLDivElement>()
  const [first, second] = content.hero.lines
  const [before, after = ''] = second.split('{mark}')
  useIntroOnce()

  return (
    <section aria-labelledby="plugin-title" className="relative isolate">
      {/* Constant script that skips the entrance before paint; no user input. */}
      {/* oxlint-disable-next-line react/no-danger */}
      <script dangerouslySetInnerHTML={{ __html: INTRO_SCRIPT }} />
      <div className="container mx-auto flex flex-col items-center gap-10 px-4 pt-12 pb-8 sm:px-6 sm:pt-20">
        <div className="flex flex-col items-center gap-6 text-center">
          <Eyebrow className="mk-plugin-rise gap-1.5" style={staggerStyle(0)}>
            <plugin.Icon aria-hidden className="text-primary" />
            Plugin · {plugin.name}
          </Eyebrow>
          <h1
            className="max-w-4xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl"
            id="plugin-title"
          >
            <span className="mk-plugin-line">
              <span style={staggerStyle(0)}>{first}</span>
            </span>{' '}
            <span className="mk-plugin-line">
              <span style={staggerStyle(1)}>
                {before}
                {headingMark(content.hero.mark)}
                {after}
              </span>
            </span>
          </h1>
          <p
            className="mk-plugin-rise text-muted-foreground max-w-2xl text-base leading-relaxed text-pretty sm:text-lg"
            style={staggerStyle(3)}
          >
            {content.hero.lead}
          </p>
          <div
            className="mk-plugin-rise flex flex-wrap justify-center gap-3"
            style={staggerStyle(4)}
          >
            <a
              className={cn(
                buttonVariants({ size: 'lg' }),
                BUTTON,
                'mk-press mk-step',
              )}
              href="#add"
            >
              <Terminal aria-hidden />
              Add the {plugin.name.toLowerCase()}
            </a>
            <Link<RegisteredRouter, string, string>
              className={cn(
                buttonVariants({ size: 'lg', variant: 'outline' }),
                BUTTON,
                'mk-press mk-step bg-card',
              )}
              href={plugin.live}
            >
              <Eye aria-hidden />
              {content.hero.live}
            </Link>
          </div>
        </div>

        <div
          className="mk-plugin-stage-in bg-muted/40 relative isolate w-full overflow-hidden rounded-3xl border p-3 sm:p-8 lg:p-10"
          style={staggerStyle(2)}
          {...lean}
        >
          <div aria-hidden className="mk-grid absolute inset-0 -z-10" />
          <Collage mode="lean" priority spec={content.stage} />
        </div>
      </div>
    </section>
  )
}
