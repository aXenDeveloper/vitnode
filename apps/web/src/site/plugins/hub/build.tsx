import { Hammer } from 'lucide-react'

import {
  ActionLink,
  Eyebrow,
  MarketingSection,
  TextLink,
} from '@/site/marketing/shared'

import { BoxPet } from './box-pet'
import { MakeCommand } from './commands'
import { BUILD } from './content'
import { useHub } from './hub-context'
import { useNear } from './use-near'

/**
 * "Build your own", with Tabby waiting in a delivery box: it looks out when
 * the pointer comes near, cheers when a command is copied and can be petted.
 */
export const HubBuild = () => {
  const { copies } = useHub()
  const near = useNear<HTMLDivElement>(80)

  return (
    <MarketingSection id="build" labelledBy="build-title">
      <div
        className="bg-muted/60 grid items-center gap-10 rounded-3xl p-6 sm:p-10 lg:grid-cols-12 lg:gap-12 lg:p-12"
        ref={near.ref}
      >
        <div className="flex min-w-0 flex-col items-start gap-5 lg:col-span-7">
          <Eyebrow>{BUILD.eyebrow}</Eyebrow>
          <h2
            className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl"
            id="build-title"
          >
            {BUILD.title}
          </h2>
          <p className="text-muted-foreground max-w-xl text-lg leading-relaxed text-pretty">
            {BUILD.lead}
          </p>
          <MakeCommand />
          <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
            <ActionLink
              className="mk-press mk-step"
              params={{ _splat: 'guides/first-plugin' }}
              to="/docs/$"
            >
              <Hammer aria-hidden />
              Build your first plugin
            </ActionLink>
            <TextLink params={{ _splat: 'dev/plugins/create' }} to="/docs/$">
              Read the plugin guide
            </TextLink>
          </div>
        </div>

        <div className="flex flex-col items-center gap-4 lg:col-span-5">
          <BoxPet
            burst={copies}
            className="w-56 sm:w-72"
            isNear={near.isNear}
          />
          <p className="text-muted-foreground max-w-xs text-center text-sm leading-relaxed text-pretty">
            {BUILD.caption}
          </p>
        </div>
      </div>
    </MarketingSection>
  )
}
