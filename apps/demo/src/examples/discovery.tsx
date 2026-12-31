import React from 'react'
import {
  discoverContent,
  type DiscoveryOptions,
} from '../../../../packages/api/src/content/discovery'

const now = Date.UTC(2026, 6, 12)
const stories = [
  {
    key: 'a',
    title: 'A weekend on the Baltic coast',
    authors: ['Alicja'],
    views: 845,
    recent: { views: 12 },
    tags: ['Travel'],
    publishedAt: now - 86400000 * 5,
  },
  {
    key: 'b',
    title: 'Photographing Gdańsk at dawn',
    authors: ['Tomasz'],
    views: 146,
    recent: { views: 89 },
    tags: ['Photography'],
    publishedAt: now - 3600000,
  },
  {
    key: 'c',
    title: 'Three routes across the dunes',
    authors: ['Alicja'],
    views: 314,
    recent: { views: 45 },
    tags: ['Travel'],
    publishedAt: now - 86400000,
  },
]
const modes: Record<DiscoveryOptions['mode'], string> = {
  popular: 'Most viewed',
  trending: 'Trending',
  related: 'Related',
  personalized: 'For you',
  following: 'Following',
  continue: 'Continue reading',
  similar: 'Similar',
}
export default function DiscoveryExample() {
  const [mode, setMode] = React.useState<DiscoveryOptions['mode']>('trending')
  const [muted, setMuted] = React.useState<string[]>([])
  const results = discoverContent(stories, {
    mode,
    now,
    source: { key: 'source', publishedAt: now, tags: ['Travel'] },
    interests: { authors: ['Alicja'] },
    muted: new Set(muted),
    similarity: new Map([
      ['b', 0.85],
      ['c', 0.34],
    ]),
    progress: new Map([['a', { fraction: 0.65, at: now }]]),
  })
  return (
    <main className="mx-auto max-w-2xl space-y-5 p-4">
      <p className="text-muted-foreground text-sm">Blog · Sample activity</p>
      <h1 className="text-3xl font-semibold tracking-tight">Explore stories</h1>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(modes) as DiscoveryOptions['mode'][]).map((key) => (
          <button
            type="button"
            className="rounded-full border px-3 py-2 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            aria-pressed={mode === key}
            key={key}
            onClick={() => setMode(key)}
          >
            {modes[key]}
          </button>
        ))}
      </div>
      <ol className="divide-y border-y" aria-live="polite">
        {results.map((item) => (
          <li
            key={item.key}
            className="flex items-center justify-between gap-4 py-5"
          >
            <div>
              <p className="text-muted-foreground text-sm">
                {item.tags[0]} · {item.authors[0]}
              </p>
              <h2 className="font-semibold">{item.title}</h2>
              <p className="text-sm">
                {item.views} views · {item.recent.views} this week
              </p>
            </div>
            <button
              type="button"
              className="text-muted-foreground p-2 text-sm"
              aria-label={'Mute ' + item.title}
              onClick={() => setMuted([...muted, item.key])}
            >
              Mute
            </button>
          </li>
        ))}
      </ol>
      {!results.length && <p>No matching stories.</p>}
      {muted.length > 0 && (
        <button type="button" onClick={() => setMuted([])}>
          Restore muted stories
        </button>
      )}
    </main>
  )
}
