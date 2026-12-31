import React from 'react'

import { ReadingControls } from '../../../../packages/vitnode/src/tanstack/content/reading'

const labels = {
  position: 'Reading position',
  savePosition: 'Save position',
  resume: 'Continue reading',
  markRead: 'Mark as read',
  markUnread: 'Mark as unread',
  mute: 'Mute in the blog feed',
  unmute: 'Show in the blog feed',
  pin: 'Pin',
  feature: 'Feature',
  removePin: 'Unpin',
  removeFeature: 'Remove highlight',
  allBlog: 'Blog home',
  expires: 'Expires',
  noExpiry: 'No expiry',
  oneDay: 'After one day',
  oneWeek: 'After one week',
  place: 'Article placement',
  saveFailed: 'Couldn’t save changes. Try again.',
  loadFailed: 'Reload reading settings',
}

/** Standalone article state for the browser example. */
export default function ReadingDemo() {
  const [progress, setProgress] = React.useState(42)
  const [muted, setMuted] = React.useState(false)
  const [scope, setScope] = React.useState(0)
  const [placements, setPlacements] = React.useState<string[]>(['0:pin'])
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-5 p-5 text-foreground">
      <p className="text-sm font-medium text-muted-foreground">
        Blog / Community
      </p>
      <h1 className="text-3xl font-semibold tracking-tight">
        Building a better discussion space
      </h1>
      <ReadingControls
        active={(['pin', 'feature'] as const).filter((kind) =>
          placements.includes(`${scope}:${kind}`),
        )}
        busy={false}
        canPlace
        labels={labels}
        muted={muted}
        progress={progress}
        scope={scope}
        scopes={[{ id: 1, name: 'Community' }]}
        onScope={setScope}
        onResume={() => document.getElementById('resume')?.scrollIntoView()}
        position={() => 68}
        onSave={(action) => {
          if ('muted' in action) setMuted(action.muted)
          else if ('progress' in action) setProgress(action.progress)
          else {
            const key = `${action.scope}:${action.kind}`
            setPlacements((previous) =>
              action.enabled
                ? [...previous, key]
                : previous.filter((item) => item !== key),
            )
          }
        }}
      />
      <p id="resume" className="leading-relaxed">
        A useful discussion starts with a clear question. Give readers enough
        context to contribute and link to earlier decisions.
      </p>
    </main>
  )
}
