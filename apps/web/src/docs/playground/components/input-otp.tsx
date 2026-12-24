import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
  REGEXP_ONLY_CHARS,
  REGEXP_ONLY_DIGITS,
  REGEXP_ONLY_DIGITS_AND_CHARS,
} from '@vitnode/core/components/ui/input-otp'
import { Label } from '@vitnode/core/components/ui/label'
import React from 'react'

import type { JsxNode } from '../jsx-code'

import { definePlayground, PlaygroundSelect } from '../shell'

const PATTERNS = {
  none: undefined,
  REGEXP_ONLY_DIGITS,
  REGEXP_ONLY_CHARS,
  REGEXP_ONLY_DIGITS_AND_CHARS,
}

type PatternName = keyof typeof PATTERNS

interface Values extends Record<string, unknown> {
  'aria-invalid': boolean
  disabled: boolean
  isVerifying: boolean
  maxLength: number
  pattern: PatternName
  verifiedLabel: string
}

const LABEL = 'Verification code'
const ERROR = 'That code doesn’t match. Check it and try again.'

const lengthOf = (values: Values) =>
  Math.min(Math.max(Math.round(values.maxLength), 1), 8)

/** Slot counts per group: two halves for even codes of 6+, like `AutoFormInputOTP`. */
const groupsOf = (length: number) =>
  length >= 6 && length % 2 === 0 ? [length / 2, length / 2] : [length]

const startOf = (groups: number[], groupIndex: number) =>
  groups.slice(0, groupIndex).reduce((sum, size) => sum + size, 0)

const InputOTPPreview = ({ values }: { values: Values }) => {
  const id = React.useId()
  const length = lengthOf(values)
  const groups = groupsOf(length)
  const invalid = values['aria-invalid']

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{LABEL}</Label>
      <InputOTP
        aria-describedby={`${id}-help`}
        aria-invalid={invalid || undefined}
        disabled={values.disabled}
        id={id}
        isVerifying={values.isVerifying}
        // A new length or pattern starts from an empty code.
        key={`${length}-${values.pattern}`}
        maxLength={length}
        pattern={PATTERNS[values.pattern]}
        verifiedLabel={values.verifiedLabel || undefined}
      >
        {groups.map((size, groupIndex) => {
          const start = startOf(groups, groupIndex)

          return (
            <React.Fragment key={start}>
              {groupIndex > 0 && <InputOTPSeparator />}
              <InputOTPGroup>
                {Array.from({ length: size }, (_, slot) => (
                  <InputOTPSlot index={start + slot} key={start + slot} />
                ))}
              </InputOTPGroup>
            </React.Fragment>
          )
        })}
      </InputOTP>
      <p
        className={
          invalid
            ? 'text-destructive text-sm leading-relaxed'
            : 'text-muted-foreground text-sm leading-relaxed'
        }
        id={`${id}-help`}
      >
        {invalid ? ERROR : 'We sent a code to your email.'}
      </p>
    </div>
  )
}

export default definePlayground<Values>({
  initial: {
    'aria-invalid': false,
    disabled: false,
    isVerifying: false,
    maxLength: 6,
    pattern: 'REGEXP_ONLY_DIGITS',
    verifiedLabel: '',
  },
  controls: {
    maxLength: { kind: 'number', max: 8, min: 1 },
    pattern: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(pattern) => set({ pattern: pattern as PatternName })}
          options={Object.keys(PATTERNS)}
          value={values.pattern}
        />
      ),
    },
    disabled: { kind: 'boolean' },
    isVerifying: { kind: 'boolean' },
    verifiedLabel: { kind: 'text', placeholder: 'Code verified' },
    'aria-invalid': { kind: 'boolean' },
  },
  render: (values) => <InputOTPPreview values={values} />,
  code: (values): JsxNode[] => {
    const length = lengthOf(values)
    const groups = groupsOf(length)

    return [
      { name: 'Label', props: { htmlFor: 'code' }, children: [LABEL] },
      {
        name: 'InputOTP',
        props: {
          'aria-invalid': values['aria-invalid'],
          disabled: values.disabled,
          id: 'code',
          isVerifying: values.isVerifying,
          maxLength: length,
          pattern:
            values.pattern === 'none'
              ? undefined
              : { expression: values.pattern },
          verifiedLabel: values.verifiedLabel || undefined,
        },
        children: groups.flatMap((size, groupIndex): JsxNode[] => {
          const start = startOf(groups, groupIndex)
          const group: JsxNode = {
            name: 'InputOTPGroup',
            children: Array.from({ length: size }, (_, slot) => ({
              name: 'InputOTPSlot',
              props: { index: start + slot },
            })),
          }

          return groupIndex > 0
            ? [{ name: 'InputOTPSeparator' }, group]
            : [group]
        }),
      },
    ]
  },
})
