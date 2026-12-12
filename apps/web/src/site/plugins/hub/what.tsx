import { Puzzle } from 'lucide-react'
import { useState } from 'react'

import { WHAT_PARTS } from './content'
import { HubWindow } from './hub-window'

const SCREENS = WHAT_PARTS.map(({ screen }) => screen)

/**
 * "What a plugin is": the three things a plugin brings, as cards beside one
 * large window. Picking one cross-fades to its screen and glides the bright
 * region onto the place where it lives.
 */
export const HubWhat = () => {
  const [index, setIndex] = useState(0)
  const part = WHAT_PARTS[index] ?? WHAT_PARTS[0]

  return (
    <section aria-labelledby="what-title" className="ps-build" id="what">
      <div className="ps-wrap ps-block">
        <div className="ps-copy">
          <span className="ps-label">
            <Puzzle aria-hidden />
            What a plugin is
          </span>
          <h2 id="what-title">
            One plugin is <span>one whole feature.</span>
          </h2>
          <p>
            You add it once. These three things come with it. Pick one to see
            where it lives.
          </p>
        </div>
        <div className="ps-split ps-what">
          <div
            aria-label="What comes with a plugin"
            className="ps-parts"
            role="group"
          >
            {WHAT_PARTS.map(({ Icon, text, title }, partIndex) => (
              <button
                aria-pressed={partIndex === index}
                key={title}
                onClick={() => setIndex(partIndex)}
                type="button"
              >
                <span>
                  <Icon aria-hidden />
                  {title}
                </span>
                <span>{text}</span>
              </button>
            ))}
          </div>
          <div className="ps-live">
            <span className="text-muted-foreground text-sm font-medium">
              Where it lives
            </span>
            <HubWindow
              active={part.screen}
              chip={part.chip}
              screens={SCREENS}
              spot={part.spot}
            />
          </div>
        </div>
      </div>
    </section>
  )
}
