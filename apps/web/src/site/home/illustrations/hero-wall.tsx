import type { Screen } from '@/site/marketing/screens'

import { ScreenShot } from '@/site/marketing/screen-frame'
import { SCREENS } from '@/site/marketing/screens'

/** Each column drifts at its own pace; every second one runs the other way. */
const COLUMNS: readonly { duration: string; screens: readonly Screen[] }[] = [
  {
    duration: '90s',
    screens: [SCREENS.forumFeed, SCREENS.profile, SCREENS.shop],
  },
  {
    duration: '70s',
    screens: [SCREENS.blogIndex, SCREENS.adminArticles, SCREENS.forumTopic],
  },
  {
    duration: '100s',
    screens: [SCREENS.forumTopic, SCREENS.forumFeed, SCREENS.blogIndex],
  },
  {
    duration: '80s',
    screens: [SCREENS.adminArticles, SCREENS.shop, SCREENS.profile],
  },
]

const Columns = ({ count }: { count: number }) => (
  <>
    {COLUMNS.slice(0, count).map(({ duration, screens }, column) => (
      <div
        className="mk-wall-column mk-anim-wall"
        data-reverse={column % 2 === 1 ? '' : undefined}
        key={duration}
        style={{ '--mk-duration': duration } as React.CSSProperties}
      >
        {/* The list is doubled so the drift can loop without a seam. */}
        {[...screens, ...screens].map((screen, index) => (
          <div
            className="bg-card overflow-hidden rounded-xl border shadow-lg"
            // oxlint-disable-next-line react/no-array-index-key -- the list is doubled on purpose and never reorders
            key={index}
          >
            <ScreenShot screen={screen} />
          </div>
        ))}
      </div>
    ))}
  </>
)

/**
 * Wide screens: a leaning wall of real screens stands behind the hero copy and
 * leaves a clearing in the middle for it.
 */
export const HeroWall = () => (
  <>
    <div aria-hidden className="mk-wall" inert>
      <Columns count={4} />
    </div>
    <div aria-hidden className="mk-wall-fade" />
  </>
)

/**
 * Narrow screens: the copy needs the whole width, so the wall becomes a band
 * of its own under it, at full strength.
 */
export const HeroWallBand = () => (
  <div aria-hidden className="mk-wall-band-frame" inert>
    <div className="mk-wall-band">
      <Columns count={3} />
    </div>
  </div>
)
