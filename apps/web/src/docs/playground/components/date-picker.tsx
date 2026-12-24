import { DatePicker } from '@vitnode/core/components/ui/date-picker'
import { Label } from '@vitnode/core/components/ui/label'
import React from 'react'

import { definePlayground, PlaygroundSelect } from '../shell'

type DateStyle = 'full' | 'long' | 'medium' | 'short'

interface Values extends Record<string, unknown> {
  allowClear: boolean
  calendarProps: 'birthday' | 'none'
  dateStyle: DateStyle
  disabled: boolean
  placeholder: string
}

const BIRTHDAY_CODE = `{
    captionLayout: 'dropdown',
    disabled: { after: new Date() },
    endMonth: new Date(),
    startMonth: new Date(new Date().getFullYear() - 100, 0),
  }`

const DatePickerStage = ({ values }: { values: Values }) => {
  const id = React.useId()
  const [date, setDate] = React.useState<Date>()
  const [today] = React.useState(() => new Date())

  return (
    <div className="flex w-72 max-w-full flex-col gap-2">
      <Label htmlFor={id}>Event date</Label>
      <DatePicker
        allowClear={values.allowClear}
        calendarProps={
          values.calendarProps === 'birthday'
            ? {
                captionLayout: 'dropdown',
                disabled: { after: today },
                endMonth: today,
                startMonth: new Date(today.getFullYear() - 100, 0),
              }
            : undefined
        }
        dateFormat={{ dateStyle: values.dateStyle }}
        disabled={values.disabled}
        id={id}
        onChange={setDate}
        placeholder={values.placeholder || undefined}
        value={date}
      />
    </div>
  )
}

export default definePlayground<Values>({
  initial: {
    allowClear: true,
    calendarProps: 'none',
    dateStyle: 'long',
    disabled: false,
    placeholder: '',
  },
  controls: {
    placeholder: { kind: 'text', placeholder: 'Pick a date' },
    allowClear: { kind: 'boolean' },
    dateFormat: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground font-mono text-xs">
            dateStyle
          </span>
          <div className="w-40">
            <PlaygroundSelect
              id={id}
              onChange={(dateStyle) =>
                set({ dateStyle: dateStyle as DateStyle })
              }
              options={['full', 'long', 'medium', 'short']}
              value={values.dateStyle}
            />
          </div>
        </div>
      ),
    },
    calendarProps: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(calendarProps) =>
            set({ calendarProps: calendarProps as Values['calendarProps'] })
          }
          options={['none', 'birthday']}
          value={values.calendarProps}
        />
      ),
    },
    disabled: { kind: 'boolean' },
  },
  render: (values) => <DatePickerStage values={values} />,
  code: (values) => [
    {
      name: 'Label',
      props: { htmlFor: 'event-date' },
      children: ['Event date'],
    },
    {
      name: 'DatePicker',
      props: {
        allowClear: values.allowClear,
        calendarProps:
          values.calendarProps === 'birthday'
            ? { expression: BIRTHDAY_CODE }
            : undefined,
        dateFormat:
          values.dateStyle === 'long'
            ? undefined
            : { expression: `{ dateStyle: '${values.dateStyle}' }` },
        disabled: values.disabled,
        id: 'event-date',
        onChange: { expression: 'setDate' },
        placeholder: values.placeholder || undefined,
        value: { expression: 'date' },
      },
    },
  ],
})
