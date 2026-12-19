import {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
  NumberFieldScrubArea,
} from '@vitnode/core/components/ui/number-field'
import { cn } from 'cn'
import React from 'react'

import { definePlayground, unlessDefault } from '../shell'

interface Values extends Record<string, unknown> {
  allowWheelScrub: boolean
  disabled: boolean
  largeStep: number
  max: number
  min: number
  readOnly: boolean
  size: 'default' | 'lg' | 'sm'
  snapOnStep: boolean
  step: number
  /** Presets show the field without its label. */
  thumbnail: boolean
}

const LABEL = 'Coffees per day'

const NumberFieldPreview = ({ values }: { values: Values }) => {
  const id = React.useId()

  return (
    <NumberField
      allowWheelScrub={values.allowWheelScrub}
      className={cn(values.thumbnail ? 'w-32' : 'w-56')}
      defaultValue={2}
      disabled={values.disabled}
      id={id}
      largeStep={values.largeStep > 0 ? values.largeStep : undefined}
      max={Math.max(values.max, values.min)}
      min={values.min}
      readOnly={values.readOnly}
      size={values.size}
      snapOnStep={values.snapOnStep}
      step={values.step > 0 ? values.step : undefined}
    >
      {values.thumbnail ? null : (
        <NumberFieldScrubArea htmlFor={id} label={LABEL} />
      )}
      <NumberFieldGroup>
        <NumberFieldDecrement />
        <NumberFieldInput aria-label={values.thumbnail ? LABEL : undefined} />
        <NumberFieldIncrement />
      </NumberFieldGroup>
    </NumberField>
  )
}

export default definePlayground<Values>({
  initial: {
    allowWheelScrub: false,
    disabled: false,
    largeStep: 10,
    max: 8,
    min: 0,
    readOnly: false,
    size: 'default',
    snapOnStep: false,
    step: 1,
    thumbnail: false,
  },
  presetValues: { thumbnail: true },
  presets: [
    { label: 'sm', values: { size: 'sm' } },
    { label: 'default', values: { size: 'default' } },
    { label: 'lg', values: { size: 'lg' } },
  ],
  controls: {
    min: { kind: 'number' },
    max: { kind: 'number' },
    step: { kind: 'number', min: 1 },
    largeStep: { kind: 'number', min: 1 },
    snapOnStep: { kind: 'boolean' },
    size: { kind: 'select' },
    allowWheelScrub: { kind: 'boolean' },
    disabled: { kind: 'boolean' },
    readOnly: { kind: 'boolean' },
  },
  render: (values) => <NumberFieldPreview values={values} />,
  code: (values) => ({
    name: 'NumberField',
    props: {
      allowWheelScrub: values.allowWheelScrub,
      defaultValue: 2,
      disabled: values.disabled,
      id: { expression: 'id' },
      largeStep: unlessDefault(values.largeStep, 10),
      max: values.max,
      min: values.min,
      readOnly: values.readOnly,
      size: unlessDefault(values.size, 'default'),
      snapOnStep: values.snapOnStep,
      step: unlessDefault(values.step, 1),
    },
    children: [
      {
        name: 'NumberFieldScrubArea',
        props: { htmlFor: { expression: 'id' }, label: LABEL },
      },
      {
        name: 'NumberFieldGroup',
        children: [
          { name: 'NumberFieldDecrement' },
          { name: 'NumberFieldInput' },
          { name: 'NumberFieldIncrement' },
        ],
      },
    ],
  }),
})
