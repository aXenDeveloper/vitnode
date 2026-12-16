import type { SolutionSlug } from '../catalog'

import guildVideo from './reels/guild.webm'
import guildPoster from './reels/guild.webp'
import membershipVideo from './reels/membership.webm'
import membershipPoster from './reels/membership.webp'
import projectVideo from './reels/project.webm'
import projectPoster from './reels/project.webp'
import publishingVideo from './reels/publishing.webm'
import publishingPoster from './reels/publishing.webp'
import supportVideo from './reels/support.webm'
import supportPoster from './reels/support.webp'

export interface Tour {
  poster: string
  slug: SolutionSlug
  video: string
}

/** The recorded walkthroughs; their words are `site.solutions.tours.<slug>`. */
export const tours: readonly Tour[] = [
  { poster: supportPoster, slug: 'help-center', video: supportVideo },
  { poster: membershipPoster, slug: 'membership-site', video: membershipVideo },
  { poster: projectPoster, slug: 'open-source-hub', video: projectVideo },
  { poster: guildPoster, slug: 'gaming-guild', video: guildVideo },
  {
    poster: publishingPoster,
    slug: 'multilingual-magazine',
    video: publishingVideo,
  },
]
