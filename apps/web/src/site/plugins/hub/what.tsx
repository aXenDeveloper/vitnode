import { MarketingSection, SectionHeading } from '@/site/marketing/shared'

import { WHAT, WHAT_PARTS } from './content'
import { HubWindow } from './hub-window'

/** "What a plugin is": three whole screens, each with one bright region. */
export const HubWhat = () => (
  <div className="bg-muted/40 border-y">
    <MarketingSection labelledBy="parts-title">
      <SectionHeading
        align="center"
        eyebrow={WHAT.eyebrow}
        id="parts-title"
        title={WHAT.title}
      >
        {WHAT.lead}
      </SectionHeading>
      <ul className="grid gap-x-6 gap-y-10 lg:grid-cols-3">
        {WHAT_PARTS.map(({ chip, screen, spot, text, title }) => (
          <li className="flex min-w-0 flex-col gap-5" key={title}>
            <HubWindow
              active={screen}
              chip={chip}
              screens={[screen]}
              spot={spot}
            />
            <div className="flex flex-col gap-2">
              <h3 className="text-xl font-semibold tracking-tight text-balance">
                {title}
              </h3>
              <p className="text-muted-foreground leading-relaxed text-pretty">
                {text}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </MarketingSection>
  </div>
)
