import { SpeakerHighIcon, SpeakerLowIcon } from '@phosphor-icons/react/ssr'
import { Slider } from '@vitnode/core/components/ui/slider'
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@vitnode/core/components/ui/toggle-group'

import { definePlayground, PlaygroundSelect, unlessDefault } from '../shell'

interface Values extends Record<string, unknown> {
  disabled: boolean
  format: 'none' | 'USD'
  max: number
  min: number
  orientation: 'horizontal' | 'vertical'
  range: boolean
  showValue: boolean
  step: number
}

const CURRENCY = {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
} as const

const clamp = (value: number, { max, min }: Values) =>
  Math.min(Math.max(value, min), max)

const defaultValueOf = (values: Values) =>
  values.range ? [clamp(20, values), clamp(80, values)] : clamp(40, values)

const labelOf = (values: Values) => (values.range ? 'Price' : 'Volume')

const SliderPreview = ({ values }: { values: Values }) => {
  const defaultValue = defaultValueOf(values)
  const slider = (
    <Slider
      aria-label={labelOf(values)}
      defaultValue={defaultValue}
      disabled={values.disabled}
      format={values.format === 'USD' ? CURRENCY : undefined}
      // A new default only applies to a fresh slider.
      key={JSON.stringify(defaultValue)}
      max={Math.max(values.max, values.min + 1)}
      min={values.min}
      orientation={values.orientation}
      showValue={values.showValue}
      step={values.step > 0 ? values.step : 1}
    />
  )

  if (values.orientation === 'vertical')
    return <div className="h-40">{slider}</div>

  if (values.range) return <div className="flex w-sm">{slider}</div>

  return (
    <div className="flex w-sm items-center gap-3">
      <SpeakerLowIcon
        aria-hidden="true"
        className="text-muted-foreground size-4 shrink-0"
        weight="duotone"
      />
      {slider}
      <SpeakerHighIcon
        aria-hidden="true"
        className="text-muted-foreground size-4 shrink-0"
        weight="duotone"
      />
    </div>
  )
}

export default definePlayground<Values>({
  initial: {
    disabled: false,
    format: 'none',
    max: 100,
    min: 0,
    orientation: 'horizontal',
    range: false,
    showValue: true,
    step: 1,
  },
  controls: {
    defaultValue: {
      kind: 'custom',
      render: ({ set, values }) => (
        <ToggleGroup
          aria-label="Thumbs"
          onValueChange={(value: string[]) => {
            const [next] = value
            if (next) set({ range: next === 'range' })
          }}
          value={[values.range ? 'range' : 'single']}
        >
          <ToggleGroupItem value="single">One number</ToggleGroupItem>
          <ToggleGroupItem value="range">Range</ToggleGroupItem>
        </ToggleGroup>
      ),
    },
    showValue: { kind: 'boolean' },
    format: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(format) => set({ format: format as Values['format'] })}
          options={['none', 'USD']}
          value={values.format}
        />
      ),
    },
    orientation: { kind: 'select' },
    min: { kind: 'number' },
    max: { kind: 'number' },
    step: { kind: 'number', min: 1 },
    disabled: { kind: 'boolean' },
  },
  render: (values) => <SliderPreview values={values} />,
  code: (values) => {
    const defaultValue = defaultValueOf(values)
    const slider = {
      name: 'Slider',
      props: {
        'aria-label': labelOf(values),
        defaultValue: Array.isArray(defaultValue)
          ? { expression: `[${defaultValue.join(', ')}]` }
          : defaultValue,
        disabled: values.disabled,
        format:
          values.format === 'USD'
            ? {
                expression:
                  "{ style: 'currency', currency: 'USD', maximumFractionDigits: 0 }",
              }
            : undefined,
        max: unlessDefault(values.max, 100),
        min: unlessDefault(values.min, 0),
        orientation: unlessDefault(values.orientation, 'horizontal'),
        showValue: values.showValue,
        step: unlessDefault(values.step, 1),
      },
    }

    if (values.orientation === 'vertical')
      return { name: 'div', props: { className: 'h-40' }, children: [slider] }

    return slider
  },
})
