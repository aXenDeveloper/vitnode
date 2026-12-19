import { ArrowCounterClockwiseIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@vitnode/core/components/ui/button'
import { cn } from 'cn'
import React from 'react'

import { definePlayground } from '../shell'

// Full class names, so Tailwind finds every one it has to generate.
const COLORS = {
  none: '',
  primary: 'shimmer-color-primary',
  success: 'shimmer-color-success',
  warn: 'shimmer-color-warn',
  destructive: 'shimmer-color-destructive',
}
const DURATIONS = {
  '1000': 'shimmer-duration-1000',
  '2000': '',
  '3500': 'shimmer-duration-3500',
}
const SPREADS = {
  default: '',
  '12': 'shimmer-spread-12',
  '24': 'shimmer-spread-24',
  '[30%]': 'shimmer-spread-[30%]',
}
const ANGLES = { '0': 'shimmer-angle-0', '20': '', '45': 'shimmer-angle-45' }

interface Values extends Record<string, unknown> {
  'shimmer-angle-<number>': keyof typeof ANGLES
  'shimmer-color-<color>': keyof typeof COLORS
  'shimmer-duration-<ms>': keyof typeof DURATIONS
  'shimmer-none': boolean
  'shimmer-once': boolean
  'shimmer-reverse': boolean
  'shimmer-spread-<number>': keyof typeof SPREADS
}

const TEXT_CLASS = 'text-muted-foreground'

const classNameOf = (values: Values) =>
  cn(
    'shimmer',
    COLORS[values['shimmer-color-<color>']],
    DURATIONS[values['shimmer-duration-<ms>']],
    SPREADS[values['shimmer-spread-<number>']],
    ANGLES[values['shimmer-angle-<number>']],
    values['shimmer-reverse'] && 'shimmer-reverse',
    values['shimmer-once'] && 'shimmer-once',
    values['shimmer-none'] && 'shimmer-none',
    TEXT_CLASS,
  )

const ShimmerStage = ({ values }: { values: Values }) => {
  const [replays, setReplays] = React.useState(0)
  const className = classNameOf(values)

  return (
    <div className="flex flex-col items-center gap-4">
      <p
        className={cn(className, 'text-2xl font-medium text-balance')}
        // A new class list or a replay restarts the sweep.
        key={`${className}-${replays}`}
      >
        Generating response...
      </p>
      {values['shimmer-once'] ? (
        <Button
          onClick={() => setReplays((count) => count + 1)}
          size="sm"
          variant="outline"
        >
          <ArrowCounterClockwiseIcon aria-hidden weight="duotone" />
          Replay
        </Button>
      ) : null}
    </div>
  )
}

export default definePlayground<Values>({
  initial: {
    'shimmer-angle-<number>': '20',
    'shimmer-color-<color>': 'none',
    'shimmer-duration-<ms>': '2000',
    'shimmer-none': false,
    'shimmer-once': false,
    'shimmer-reverse': false,
    'shimmer-spread-<number>': 'default',
  },
  controls: {
    'shimmer-color-<color>': { kind: 'select', options: Object.keys(COLORS) },
    'shimmer-duration-<ms>': {
      kind: 'select',
      options: Object.keys(DURATIONS),
    },
    'shimmer-spread-<number>': {
      kind: 'select',
      options: Object.keys(SPREADS),
    },
    'shimmer-angle-<number>': { kind: 'select', options: Object.keys(ANGLES) },
    'shimmer-reverse': { kind: 'boolean' },
    'shimmer-once': { kind: 'boolean' },
    'shimmer-none': { kind: 'boolean' },
  },
  render: (values) => <ShimmerStage values={values} />,
  code: (values) => ({
    name: 'p',
    props: { className: classNameOf(values) },
    children: ['Generating response...'],
  }),
})
