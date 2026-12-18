import { AspectRatio } from '@vitnode/core/components/ui/aspect-ratio'
import { cn } from 'cn'

import adminDashboardDark from '@/site/home/assets/admin-dashboard-dark-800.webp'
import adminDashboardLight from '@/site/home/assets/admin-dashboard-light-800.webp'

import { definePlayground, unlessDefault } from '../shell'

const RATIOS = {
  '1': 1,
  '4 / 3': 4 / 3,
  '9 / 16': 9 / 16,
  '16 / 9': 16 / 9,
  '21 / 9': 21 / 9,
}

type RatioName = keyof typeof RATIOS

interface Values extends Record<string, unknown> {
  /** Shrinks the frame in the presets strip. */
  compact: boolean
  ratio: RatioName
}

const preset = (ratio: RatioName) => ({ label: ratio, values: { ratio } })

export default definePlayground<Values>({
  initial: { compact: false, ratio: '16 / 9' },
  presetValues: { compact: true },
  presets: [
    preset('16 / 9'),
    preset('4 / 3'),
    preset('1'),
    preset('21 / 9'),
    preset('9 / 16'),
  ],
  controls: {
    ratio: {
      kind: 'select',
      options: ['16 / 9', '4 / 3', '1', '21 / 9', '9 / 16'],
    },
  },
  render: (values) => (
    // A fixed height: the frame changes width, so nothing below it moves.
    <div
      className={cn(
        'flex w-full items-center justify-center',
        values.compact ? 'h-12' : 'h-40 sm:h-56',
      )}
    >
      <AspectRatio
        className={cn(
          'bg-muted ease-fluid h-full max-w-full overflow-hidden border transition-[aspect-ratio] duration-300 motion-reduce:transition-none',
          values.compact ? 'rounded-sm' : 'rounded-lg',
        )}
        ratio={RATIOS[values.ratio]}
      >
        <img
          alt="VitNode AdminCP dashboard"
          className="size-full object-cover object-top-left dark:hidden"
          decoding="async"
          src={adminDashboardLight}
        />
        <img
          alt="VitNode AdminCP dashboard"
          className="hidden size-full object-cover object-top-left dark:block"
          decoding="async"
          src={adminDashboardDark}
        />
      </AspectRatio>
    </div>
  ),
  code: (values) => ({
    name: 'AspectRatio',
    props: {
      className: 'overflow-hidden rounded-lg',
      ratio: unlessDefault(values.ratio, '1')
        ? { expression: values.ratio }
        : undefined,
    },
    children: [
      {
        name: 'img',
        props: {
          alt: 'Forum dashboard',
          className: 'size-full object-cover',
          src: '/dashboard.webp',
        },
      },
    ],
  }),
})
