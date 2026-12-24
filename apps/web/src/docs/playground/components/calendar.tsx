import { Calendar, type DateRange } from '@vitnode/core/components/ui/calendar'
import React from 'react'

import { definePlayground, PlaygroundSelect, unlessDefault } from '../shell'

type Disabled = 'none' | 'past days' | 'past days and weekends' | 'weekends'

interface Values extends Record<string, unknown> {
  buttonVariant:
    | 'default'
    | 'destructive'
    | 'ghost'
    | 'link'
    | 'outline'
    | 'secondary'
    | 'success'
    | 'warning'
  captionLayout: 'dropdown' | 'dropdown-months' | 'dropdown-years' | 'label'
  disabled: Disabled
  fixedWeeks: boolean
  max: number
  mode: 'multiple' | 'range' | 'single'
  numberOfMonths: number
  showOutsideDays: boolean
  showWeekNumber: boolean
}

const WEEKENDS = { dayOfWeek: [0, 6] }

const DISABLED_CODE: Record<Disabled, string | undefined> = {
  none: undefined,
  'past days': '{ before: new Date() }',
  'past days and weekends': '[{ before: new Date() }, { dayOfWeek: [0, 6] }]',
  weekends: '{ dayOfWeek: [0, 6] }',
}

const STATE_NAMES = {
  multiple: ['dates', 'setDates'],
  range: ['range', 'setRange'],
  single: ['date', 'setDate'],
} satisfies Record<Values['mode'], [string, string]>

const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)

const disabledMatcher = (disabled: Disabled, today: Date) => {
  switch (disabled) {
    case 'none':
      return undefined
    case 'past days':
      return { before: today }
    case 'past days and weekends':
      return [{ before: today }, WEEKENDS]
    case 'weekends':
      return WEEKENDS
  }
}

const monthBounds = (today: Date) => ({
  endMonth: new Date(today.getFullYear() + 5, 11),
  startMonth: new Date(today.getFullYear() - 100, 0),
})

const CalendarStage = ({ values }: { values: Values }) => {
  const [today] = React.useState(() => new Date())
  const [date, setDate] = React.useState<Date | undefined>(today)
  const [dates, setDates] = React.useState<Date[] | undefined>([])
  const [range, setRange] = React.useState<DateRange | undefined>(() => ({
    from: addDays(today, 3),
    to: addDays(today, 9),
  }))

  const shared = {
    buttonVariant: values.buttonVariant,
    captionLayout: values.captionLayout,
    className: 'rounded-xl border shadow-xs',
    disabled: disabledMatcher(values.disabled, today),
    numberOfMonths: Math.min(Math.max(values.numberOfMonths, 1), 3),
    showOutsideDays: values.showOutsideDays,
    showWeekNumber: values.showWeekNumber,
    ...(values.captionLayout === 'label' ? {} : monthBounds(today)),
  }

  switch (values.mode) {
    case 'multiple':
      return (
        <Calendar
          {...shared}
          max={values.max > 0 ? values.max : undefined}
          mode="multiple"
          onSelect={setDates}
          selected={dates}
        />
      )
    case 'range':
      return (
        <Calendar
          {...shared}
          defaultMonth={range?.from}
          mode="range"
          onSelect={setRange}
          selected={range}
        />
      )
    case 'single':
      return (
        <Calendar
          {...shared}
          fixedWeeks={values.fixedWeeks}
          mode="single"
          onSelect={setDate}
          selected={date}
        />
      )
  }
}

export default definePlayground<Values>({
  initial: {
    buttonVariant: 'ghost',
    captionLayout: 'label',
    disabled: 'none',
    fixedWeeks: true,
    max: 0,
    mode: 'single',
    numberOfMonths: 1,
    showOutsideDays: true,
    showWeekNumber: false,
  },
  stageClassName: 'overflow-x-auto',
  controls: {
    mode: { kind: 'select' },
    numberOfMonths: { kind: 'number', max: 3, min: 1 },
    max: {
      kind: 'number',
      min: 0,
      disabled: (values) => values.mode !== 'multiple',
    },
    disabled: {
      kind: 'custom',
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={(value) => set({ disabled: value as Disabled })}
          options={['none', 'past days', 'weekends', 'past days and weekends']}
          value={values.disabled}
        />
      ),
    },
    captionLayout: { kind: 'select' },
    fixedWeeks: {
      kind: 'boolean',
      disabled: (values) => values.mode !== 'single',
    },
    showWeekNumber: { kind: 'boolean' },
    showOutsideDays: { kind: 'boolean' },
    buttonVariant: { kind: 'select' },
  },
  render: (values) => <CalendarStage key={values.mode} values={values} />,
  code: (values) => {
    const [value, setValue] = STATE_NAMES[values.mode]
    const year = new Date().getFullYear()
    const dropdown = values.captionLayout !== 'label'
    const disabled = DISABLED_CODE[values.disabled]

    return {
      name: 'Calendar',
      props: {
        mode: values.mode,
        numberOfMonths: unlessDefault(values.numberOfMonths, 1),
        max:
          values.mode === 'multiple' && values.max > 0 ? values.max : undefined,
        disabled: disabled ? { expression: disabled } : undefined,
        captionLayout: unlessDefault(values.captionLayout, 'label'),
        startMonth: dropdown
          ? { expression: `new Date(${year - 100}, 0)` }
          : undefined,
        endMonth: dropdown
          ? { expression: `new Date(${year + 5}, 11)` }
          : undefined,
        showWeekNumber: values.showWeekNumber,
        fixedWeeks:
          values.mode === 'single' && !values.fixedWeeks
            ? { expression: 'false' }
            : undefined,
        showOutsideDays: values.showOutsideDays
          ? undefined
          : { expression: 'false' },
        buttonVariant: unlessDefault(values.buttonVariant, 'ghost'),
        onSelect: { expression: setValue },
        selected: { expression: value },
      },
    }
  },
})
