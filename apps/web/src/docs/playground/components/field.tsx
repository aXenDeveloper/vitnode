import { Checkbox } from '@vitnode/core/components/ui/checkbox'
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@vitnode/core/components/ui/field'
import { Input } from '@vitnode/core/components/ui/input'
import { Switch } from '@vitnode/core/components/ui/switch'
import { cn } from 'cn'
import React from 'react'

import type { JsxNode } from '../jsx-code'

import { definePlayground, PlaygroundSelect, unlessDefault } from '../shell'

const CONTROLS = {
  Input: {
    description: 'Use an address you can access if you’re locked out.',
    error: 'Enter an email like name@example.com.',
    id: 'backup-email',
    label: 'Backup email',
  },
  Switch: {
    description: 'Get a summary of new topics every Monday.',
    error: 'Confirm your email to get the digest.',
    id: 'digest',
    label: 'Weekly digest',
  },
  Checkbox: {
    description: 'Email me when someone mentions me.',
    error: 'Add an email address to receive mentions.',
    id: 'mentions',
    label: 'Mentions',
  },
} as const

type ControlName = keyof typeof CONTROLS

interface Values extends Record<string, unknown> {
  children: ControlName
  'data-disabled': boolean
  'data-invalid': boolean
  orientation: 'horizontal' | 'responsive' | 'vertical'
  /** Presets show a narrower field without the description. */
  thumbnail: boolean
}

const FieldPreview = ({ values }: { values: Values }) => {
  const id = React.useId()
  const sample = CONTROLS[values.children]
  const invalid = values['data-invalid']
  const disabled = values['data-disabled']
  const shared = {
    'aria-describedby': values.thumbnail ? undefined : `${id}-help`,
    'aria-invalid': invalid || undefined,
    disabled,
    id,
  }
  const control =
    values.children === 'Input' ? (
      <Input {...shared} placeholder="name@example.com" required type="email" />
    ) : values.children === 'Switch' ? (
      <Switch {...shared} defaultChecked />
    ) : (
      <Checkbox {...shared} defaultChecked />
    )
  const label = (
    <FieldLabel htmlFor={id} required={values.children === 'Input'}>
      {sample.label}
    </FieldLabel>
  )
  const help = values.thumbnail ? null : invalid ? (
    <FieldError id={`${id}-help`}>{sample.error}</FieldError>
  ) : (
    <FieldDescription id={`${id}-help`}>{sample.description}</FieldDescription>
  )
  const field =
    values.orientation === 'vertical' ? (
      <>
        {label}
        {control}
        {help}
      </>
    ) : (
      <>
        {values.children === 'Checkbox' && control}
        <FieldContent>
          {label}
          {help}
        </FieldContent>
        {values.children !== 'Checkbox' && control}
      </>
    )

  return (
    <FieldGroup
      className={cn('max-w-full', values.thumbnail ? 'w-56' : 'w-lg')}
    >
      <Field
        data-disabled={disabled}
        data-invalid={invalid}
        orientation={values.orientation}
      >
        {field}
      </Field>
    </FieldGroup>
  )
}

export default definePlayground<Values>({
  initial: {
    children: 'Input',
    'data-disabled': false,
    'data-invalid': false,
    orientation: 'vertical',
    thumbnail: false,
  },
  presetValues: { thumbnail: true },
  presets: [
    {
      label: 'vertical',
      values: { children: 'Input', orientation: 'vertical' },
    },
    {
      label: 'horizontal',
      values: { children: 'Switch', orientation: 'horizontal' },
    },
  ],
  controls: {
    orientation: { kind: 'select' },
    'data-invalid': { kind: 'boolean' },
    'data-disabled': { kind: 'boolean' },
    children: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(next) => set({ children: next as ControlName })}
          options={Object.keys(CONTROLS)}
          value={values.children}
        />
      ),
    },
  },
  render: (values) => <FieldPreview values={values} />,
  code: (values) => {
    const sample = CONTROLS[values.children]
    const invalid = values['data-invalid']
    const disabled = values['data-disabled']
    const helpId = `${sample.id}-${invalid ? 'error' : 'description'}`
    const control: JsxNode = {
      name: values.children,
      props: {
        'aria-describedby': helpId,
        'aria-invalid': invalid,
        defaultChecked: values.children !== 'Input',
        disabled,
        id: sample.id,
        placeholder:
          values.children === 'Input' ? 'name@example.com' : undefined,
        required: values.children === 'Input',
        type: values.children === 'Input' ? 'email' : undefined,
      },
    }
    const label: JsxNode = {
      name: 'FieldLabel',
      props: { htmlFor: sample.id, required: values.children === 'Input' },
      children: [sample.label],
    }
    const help: JsxNode = invalid
      ? { name: 'FieldError', props: { id: helpId }, children: [sample.error] }
      : {
          name: 'FieldDescription',
          props: { id: helpId },
          children: [sample.description],
        }
    const field: JsxNode = {
      name: 'Field',
      props: {
        'data-disabled': disabled,
        'data-invalid': invalid,
        orientation: unlessDefault(values.orientation, 'vertical'),
      },
      children:
        values.orientation === 'vertical'
          ? [label, control, help]
          : [
              values.children === 'Checkbox' && control,
              { name: 'FieldContent', children: [label, help] },
              values.children !== 'Checkbox' && control,
            ],
    }

    // `responsive` follows the width of the surrounding group.
    return values.orientation === 'responsive'
      ? { name: 'FieldGroup', children: [field] }
      : field
  },
})
