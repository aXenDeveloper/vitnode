import {
  type DateRangeCompare,
  DateRangePicker,
  type DateRangeValue,
} from "@vitnode/core/components/ui/date-range-picker";
import { Label } from "@vitnode/core/components/ui/label";
import React from "react";

import { definePlayground } from "../shell";

interface Values extends Record<string, unknown> {
  compare: boolean;
  defaultCompare: DateRangeCompare;
  disabled: boolean;
}

const today = new Date(2026, 11, 23);

const ReportDates = ({ values }: { values: Values }) => {
  const id = React.useId();
  const [range, setRange] = React.useState<DateRangeValue>(() => ({
    from: new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29),
    to: today,
  }));

  return (
    <div className="flex w-80 max-w-full flex-col gap-2">
      <Label htmlFor={id}>Report dates</Label>
      <DateRangePicker
        {...values}
        align="start"
        disabledDays={{ after: today }}
        endMonth={today}
        id={id}
        key={values.defaultCompare}
        onChange={setRange}
        today={today}
        value={range}
      />
    </div>
  );
};

export default definePlayground<Values>({
  initial: {
    compare: true,
    defaultCompare: "previous",
    disabled: false,
  },
  controls: {
    compare: { kind: "boolean" },
    defaultCompare: { kind: "select", disabled: values => !values.compare },
    disabled: { kind: "boolean" },
  },
  presets: [
    { label: "Compare periods", values: { compare: true } },
    { label: "Dates only", values: { compare: false } },
  ],
  render: values => <ReportDates values={values} />,
  code: values => [
    {
      name: "Label",
      props: { htmlFor: "report-dates" },
      children: ["Report dates"],
    },
    {
      name: "DateRangePicker",
      props: {
        align: "start",
        compare: values.compare,
        defaultCompare: values.compare ? values.defaultCompare : undefined,
        disabled: values.disabled,
        disabledDays: { expression: "{ after: today }" },
        endMonth: { expression: "today" },
        id: "report-dates",
        onChange: { expression: "setRange" },
        today: { expression: "today" },
        value: { expression: "range" },
      },
    },
  ],
});
