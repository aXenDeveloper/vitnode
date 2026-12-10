import { cn } from 'cn'
import { Sparkles } from 'lucide-react'

import { Fragment } from '@/site/marketing/fragment'
import { Eyebrow, MarketingSection } from '@/site/marketing/shared'

import { AI, AI_ACTIONS_CUT, AI_POINTS, AI_REVIEW_CUT } from './content'
import { IconTile } from './icon-tile'

/** The line on a plugin card that says what the plugin does with AI. */
export const AiLine = ({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) => (
  <p
    className={cn(
      'text-muted-foreground flex items-start gap-2 text-sm leading-relaxed',
      className,
    )}
  >
    <Sparkles aria-hidden className="text-primary mt-1 size-4 shrink-0" />
    <span>
      <span className="text-foreground font-medium">With AI:</span> {children}
    </span>
  </p>
)

const AiPoints = () => (
  <ul className="grid gap-6">
    {AI_POINTS.map(({ Icon, link, text, title }) => (
      <li className="flex items-start gap-4" key={title}>
        <IconTile Icon={Icon} tone="solid" />
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="font-semibold">{title}</h3>
          <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
            {text}
          </p>
          {link ? (
            <a
              className="text-primary w-fit text-sm font-medium underline-offset-4 hover:underline"
              href={link.href}
              rel="noopener noreferrer"
              target="_blank"
            >
              {link.label}
            </a>
          ) : null}
        </div>
      </li>
    ))}
  </ul>
)

/**
 * "AI, included", as a dark band split in two: the words on one side, the
 * blog's review sheet and the list of AI switches layered on the other.
 */
export const HubAi = () => (
  <div className="dark bg-background text-foreground border-y">
    <MarketingSection
      className="lg:grid lg:grid-cols-12 lg:items-center lg:gap-12"
      id="ai"
      labelledBy="ai-title"
    >
      <div className="flex min-w-0 flex-col gap-8 lg:col-span-5">
        <div className="flex flex-col items-start gap-4">
          <Eyebrow>{AI.eyebrow}</Eyebrow>
          <h2
            className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl"
            id="ai-title"
          >
            {AI.title}
          </h2>
          <p className="text-muted-foreground max-w-xl text-lg leading-relaxed text-pretty">
            {AI.lead}
          </p>
          <p className="text-muted-foreground max-w-xl text-lg leading-relaxed text-pretty">
            {AI.more}
          </p>
        </div>
        <AiPoints />
      </div>

      <div className="mk-hub-collage mk-hub-collage-ai min-w-0 lg:col-span-7">
        <div>
          <Fragment cut={AI_REVIEW_CUT} depth={2} />
        </div>
        <div>
          <Fragment cut={AI_ACTIONS_CUT} depth={3} />
        </div>
      </div>
    </MarketingSection>
  </div>
)
