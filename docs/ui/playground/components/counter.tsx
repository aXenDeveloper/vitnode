import { Counter } from "@vitnode/core/components/ui/counter";

import { definePlayground, unlessDefault } from "../shell";

interface Values extends Record<string, unknown> {
  defaultValue: number;
  disabled: boolean;
  max: number;
  min: number;
  step: number;
}

export default definePlayground<Values>({
  initial: {
    defaultValue: 1,
    disabled: false,
    max: 10,
    min: 1,
    step: 1,
  },
  controls: {
    defaultValue: { kind: "number" },
    min: { kind: "number" },
    max: { kind: "number" },
    step: { kind: "number", min: 0.5, step: 0.5 },
    disabled: { kind: "boolean" },
  },
  render: values => (
    <Counter
      aria-label="Tickets"
      defaultValue={values.defaultValue}
      disabled={values.disabled}
      // A new starting value or range starts the counter over.
      key={[values.defaultValue, values.min, values.max, values.step].join()}
      max={values.max}
      min={values.min}
      step={values.step > 0 ? values.step : 1}
    />
  ),
  code: values => ({
    name: "Counter",
    props: {
      "aria-label": "Tickets",
      defaultValue: unlessDefault(values.defaultValue, 0),
      min: values.min,
      max: values.max,
      step: unlessDefault(values.step, 1),
      disabled: values.disabled,
    },
  }),
});
