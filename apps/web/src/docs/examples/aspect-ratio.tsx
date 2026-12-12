import { AspectRatio } from '@vitnode/core/components/ui/aspect-ratio'
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@vitnode/core/components/ui/toggle-group'
import React from 'react'

import adminDashboardDark from '@/site/home/assets/admin-dashboard-dark-800.webp'
import adminDashboardLight from '@/site/home/assets/admin-dashboard-light-800.webp'

const RATIOS = [
  { label: '16:9', ratio: 16 / 9, use: 'Videos and banners' },
  { label: '4:3', ratio: 4 / 3, use: 'Photos' },
  { label: '1:1', ratio: 1, use: 'Avatars and thumbnails' },
  { label: '9:16', ratio: 9 / 16, use: 'Phone screenshots' },
] as const

export default function AspectRatioExample() {
  const [value, setValue] = React.useState<string[]>(['16:9'])
  const current = RATIOS.find((item) => item.label === value[0]) ?? RATIOS[0]

  return (
    <figure className="not-prose flex w-full flex-col items-center gap-4">
      <ToggleGroup
        aria-label="Aspect ratio"
        onValueChange={(next) => {
          if (next.length > 0) setValue(next)
        }}
        value={value}
      >
        {RATIOS.map((item) => (
          <ToggleGroupItem
            className="font-mono tabular-nums"
            key={item.label}
            value={item.label}
          >
            {item.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {/* A fixed-height stage: the frame changes width, so nothing below it moves. */}
      <div className="flex h-40 w-full items-center justify-center sm:h-64">
        <AspectRatio
          className="bg-muted ease-fluid h-full overflow-hidden rounded-lg border transition-[aspect-ratio] duration-300 motion-reduce:transition-none"
          ratio={current.ratio}
        >
          <img
            alt="VitNode AdminCP dashboard"
            className="size-full object-cover object-top-left dark:hidden"
            decoding="async"
            loading="lazy"
            src={adminDashboardLight}
          />
          <img
            alt="VitNode AdminCP dashboard"
            className="hidden size-full object-cover object-top-left dark:block"
            decoding="async"
            loading="lazy"
            src={adminDashboardDark}
          />
        </AspectRatio>
      </div>

      <figcaption className="text-muted-foreground text-center text-sm leading-relaxed">
        <span className="text-foreground font-mono tabular-nums">
          {current.label}
        </span>{' '}
        {current.use}
      </figcaption>
    </figure>
  )
}
