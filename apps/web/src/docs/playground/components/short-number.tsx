import { ShortNumber } from '@vitnode/core/components/ui/short-number'

import { definePlayground, PlaygroundSelect, unlessDefault } from '../shell'

const FORMAT_OPTIONS = {
  none: undefined,
  "{ signDisplay: 'exceptZero' }": { signDisplay: 'exceptZero' },
  '{ maximumFractionDigits: 0 }': { maximumFractionDigits: 0 },
  "{ style: 'currency', currency: 'USD' }": {
    currency: 'USD',
    style: 'currency',
  },
} as const satisfies Record<string, Intl.NumberFormatOptions | undefined>

type FormatOptionsName = keyof typeof FORMAT_OPTIONS

interface Values extends Record<string, unknown> {
  formatOptions: FormatOptionsName
  threshold: number
  tooltip: boolean
  value: number
}

export default definePlayground<Values>({
  initial: {
    formatOptions: 'none',
    threshold: 1000,
    tooltip: true,
    value: 12_480,
  },
  controls: {
    value: { kind: 'number', step: 1 },
    tooltip: { kind: 'boolean' },
    formatOptions: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(formatOptions) =>
            set({ formatOptions: formatOptions as FormatOptionsName })
          }
          options={Object.keys(FORMAT_OPTIONS)}
          value={values.formatOptions}
        />
      ),
    },
    threshold: { kind: 'number', min: 0, step: 1000 },
  },
  render: (values) => (
    <dl className="flex flex-col items-center gap-1 text-center">
      <dt className="text-muted-foreground text-sm">Posts</dt>
      <dd className="text-4xl font-semibold">
        <ShortNumber
          formatOptions={FORMAT_OPTIONS[values.formatOptions]}
          threshold={values.threshold}
          tooltip={values.tooltip}
          value={values.value}
        />
      </dd>
    </dl>
  ),
  code: (values) => ({
    name: 'ShortNumber',
    props: {
      formatOptions:
        values.formatOptions === 'none'
          ? undefined
          : { expression: values.formatOptions },
      threshold: unlessDefault(values.threshold, 1000),
      tooltip: values.tooltip ? undefined : { expression: 'false' },
      value: { expression: String(values.value) },
    },
  }),
})
