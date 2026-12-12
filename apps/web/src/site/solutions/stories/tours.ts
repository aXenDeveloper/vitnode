import { solutionEntry } from '../catalog'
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

export const tours = [
  {
    ...solutionEntry('help-center'),
    label: 'Customer support',
    title: 'Answer once. Help the next hundred.',
    body: 'Turn a great reply into a guide. The next customer can find the fix before they open a ticket.',
    steps: ['Spot a repeat question', 'Write a guide', 'Share the link'],
    poster: supportPoster,
    video: supportVideo,
  },
  {
    ...solutionEntry('membership-site'),
    label: 'Memberships',
    title: 'Give regulars the first look.',
    body: 'Open a preview to your supporters before everyone else. Their member role doubles as a backstage pass.',
    steps: ['Sign in', 'Set up member roles', 'Show a role on a profile'],
    poster: membershipPoster,
    video: membershipVideo,
  },
  {
    ...solutionEntry('open-source-hub'),
    label: 'Product feedback',
    title: 'Keep the conversation going after launch.',
    body: 'Publish release notes where people can discuss them. See what worked, what broke and what to build next.',
    steps: ['Review drafts', 'Publish release notes', 'Read feedback'],
    poster: projectPoster,
    video: projectVideo,
  },
  {
    ...solutionEntry('gaming-guild'),
    label: 'Gaming',
    title: 'Never lose raid night to the chat scroll.',
    body: 'Let players join with Discord. Keep the plan in one place and send a reminder to the one friend who’s always late.',
    steps: [
      'Sign in with Discord',
      'Organize announcements',
      'Send a reminder',
    ],
    poster: guildPoster,
    video: guildVideo,
  },
  {
    ...solutionEntry('multilingual-magazine'),
    label: 'Publishing',
    title: 'One newsroom. Every language.',
    body: 'Keep translations next to the original. Editors can check drafts and publish each story without chasing files across inboxes.',
    steps: ['Switch languages', 'Check drafts', 'Read the published story'],
    poster: publishingPoster,
    video: publishingVideo,
  },
]

export type Tour = (typeof tours)[number]
