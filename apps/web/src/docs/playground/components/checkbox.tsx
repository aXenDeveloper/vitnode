import { Checkbox } from '@vitnode/core/components/ui/checkbox'
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@vitnode/core/components/ui/field'
import React from 'react'

import { definePlayground } from '../shell'

interface Values extends Record<string, unknown> {
  'aria-invalid': boolean
  defaultChecked: boolean
  disabled: boolean
  indeterminate: boolean
}

const LABEL = 'I have read the community rules'
const DESCRIPTION = 'Be kind, stay on topic, no spam.'
const ERROR = 'Accept the rules to post.'

const CheckboxPreview = ({ values }: { values: Values }) => {
  const id = React.useId()
  const invalid = values['aria-invalid']

  return (
    <Field
      className="w-sm"
      data-disabled={values.disabled}
      data-invalid={invalid}
      orientation="horizontal"
    >
      <Checkbox
        aria-describedby={invalid ? `${id}-error` : undefined}
        aria-invalid={invalid || undefined}
        defaultChecked={values.defaultChecked}
        disabled={values.disabled}
        id={id}
        indeterminate={values.indeterminate}
        // A new default only applies to a fresh checkbox.
        key={String(values.defaultChecked)}
      />
      <FieldContent>
        <FieldLabel htmlFor={id}>{LABEL}</FieldLabel>
        {invalid ? (
          <FieldError id={`${id}-error`}>{ERROR}</FieldError>
        ) : (
          <FieldDescription>{DESCRIPTION}</FieldDescription>
        )}
      </FieldContent>
    </Field>
  )
}

export default definePlayground<Values>({
  initial: {
    'aria-invalid': false,
    defaultChecked: true,
    disabled: false,
    indeterminate: false,
  },
  controls: {
    defaultChecked: { kind: 'boolean' },
    indeterminate: { kind: 'boolean' },
    disabled: { kind: 'boolean' },
    'aria-invalid': { kind: 'boolean' },
  },
  render: (values) => <CheckboxPreview values={values} />,
  code: (values) => {
    const invalid = values['aria-invalid']

    return {
      name: 'Field',
      props: {
        'data-disabled': values.disabled,
        'data-invalid': invalid,
        orientation: 'horizontal',
      },
      children: [
        {
          name: 'Checkbox',
          props: {
            'aria-describedby': invalid ? 'rules-error' : undefined,
            'aria-invalid': invalid,
            defaultChecked: values.defaultChecked,
            disabled: values.disabled,
            id: 'rules',
            indeterminate: values.indeterminate,
          },
        },
        {
          name: 'FieldContent',
          children: [
            {
              name: 'FieldLabel',
              props: { htmlFor: 'rules' },
              children: [LABEL],
            },
            invalid
              ? {
                  name: 'FieldError',
                  props: { id: 'rules-error' },
                  children: [ERROR],
                }
              : { name: 'FieldDescription', children: [DESCRIPTION] },
          ],
        },
      ],
    }
  },
})
