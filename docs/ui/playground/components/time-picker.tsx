import { Label } from "@vitnode/core/components/ui/label";
import { TimePicker } from "@vitnode/core/components/ui/time-picker";
import React from "react";

import { definePlayground, unlessDefault } from "../shell";

interface Values extends Record<string, unknown> {
  disabled: boolean;
  hourCycle: "12" | "24" | "locale";
  max: string;
  min: string;
  step: number;
}

const TimePickerStage = ({ values }: { values: Values }) => {
  const id = React.useId();

  return (
    <div className="flex w-full max-w-56 flex-col gap-2">
      <Label htmlFor={id}>Send daily digest at</Label>
      <TimePicker
        defaultValue="09:30"
        disabled={values.disabled}
        hourCycle={
          values.hourCycle === "locale"
            ? undefined
            : values.hourCycle === "12"
              ? 12
              : 24
        }
        id={id}
        max={values.max || undefined}
        min={values.min || undefined}
        step={values.step}
      />
    </div>
  );
};

export default definePlayground<Values>({
  initial: { disabled: false, hourCycle: "locale", min: "", max: "", step: 15 },
  presets: [
    { label: "12 hours", values: { hourCycle: "12" } },
    { label: "24 hours", values: { hourCycle: "24" } },
    { label: "Office hours", values: { min: "08:00", max: "18:00", step: 30 } },
  ],
  controls: {
    hourCycle: { kind: "select", options: ["locale", "12", "24"] },
    min: { kind: "text", placeholder: "00:00" },
    max: { kind: "text", placeholder: "23:59" },
    step: { kind: "number", min: 1 },
    disabled: { kind: "boolean" },
  },
  render: values => <TimePickerStage values={values} />,
  code: values => [
    {
      name: "Label",
      props: { htmlFor: "send-at" },
      children: ["Send daily digest at"],
    },
    {
      name: "TimePicker",
      props: {
        defaultValue: "09:30",
        disabled: values.disabled,
        hourCycle:
          values.hourCycle === "locale" ? undefined : Number(values.hourCycle),
        id: "send-at",
        max: values.max || undefined,
        min: values.min || undefined,
        step: unlessDefault(values.step, 15),
      },
    },
  ],
});
