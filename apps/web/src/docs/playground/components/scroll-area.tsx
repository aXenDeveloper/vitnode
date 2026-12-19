import { Input } from '@vitnode/core/components/ui/input'
import { ScrollArea } from '@vitnode/core/components/ui/scroll-area'
import { cn } from 'cn'

import { definePlayground, PlaygroundSelect } from '../shell'

const HEIGHTS = ['h-48', 'h-72', 'h-96'] as const

interface Values extends Record<string, unknown> {
  height: (typeof HEIGHTS)[number]
  rows: number
}

const MAX_ROWS = 60

const releasesOf = (count: number) =>
  Array.from({ length: count }, (_, index) => {
    const number = MAX_ROWS - index
    return {
      tag: `v1.${Math.floor(number / 10)}.${number % 10}`,
      date: new Date(2026, 8, 28 - index * 4).toLocaleDateString('en', {
        day: 'numeric',
        month: 'short',
      }),
    }
  })

export default definePlayground<Values>({
  initial: { height: 'h-72', rows: 40 },
  controls: {
    className: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(height) => set({ height: height as Values['height'] })}
          options={HEIGHTS}
          value={values.height}
        />
      ),
    },
    children: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <div className="flex items-center gap-2">
          <Input
            aria-label="Number of releases"
            className="max-w-24 tabular-nums"
            id={id}
            inputMode="numeric"
            max={MAX_ROWS}
            min={0}
            onChange={(event) => {
              const next = event.target.valueAsNumber
              if (!Number.isNaN(next))
                set({ rows: Math.min(MAX_ROWS, Math.max(0, next)) })
            }}
            type="number"
            value={values.rows}
          />
          <span className="text-muted-foreground text-sm">releases</span>
        </div>
      ),
    },
  },
  render: ({ height, rows }) => (
    <ScrollArea
      className={cn(
        'bg-card text-card-foreground w-56 rounded-lg border',
        height,
      )}
    >
      <div className="flex flex-col gap-2 p-4">
        <h3 className="text-sm font-medium">Releases</h3>
        <ul className="flex flex-col divide-y">
          {releasesOf(rows).map(({ tag, date }) => (
            <li
              className="flex items-center justify-between gap-4 py-2 text-sm"
              key={tag}
            >
              <span className="font-mono">{tag}</span>
              <span className="text-muted-foreground text-xs">{date}</span>
            </li>
          ))}
        </ul>
      </div>
    </ScrollArea>
  ),
  code: ({ height }) => ({
    name: 'ScrollArea',
    props: { className: `${height} w-56 rounded-lg border` },
    children: [
      {
        name: 'ul',
        props: { className: 'flex flex-col divide-y p-4' },
        children: ['...'],
      },
    ],
  }),
  stageClassName: 'min-h-112',
})
