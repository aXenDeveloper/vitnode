import { Checkbox } from "@vitnode/core/components/ui/checkbox";
import { Input } from "@vitnode/core/components/ui/input";
import { Label } from "@vitnode/core/components/ui/label";
import { Switch } from "@vitnode/core/components/ui/switch";
import React from "react";

import type { JsxNode } from "../jsx-code";

import { definePlayground, PlaygroundSelect, PlaygroundText } from "../shell";

/** The control the label names, with sample text and the `id` used in code. */
const CONTROLS = {
  Checkbox: { id: "terms", text: "I promise I read the terms" },
  Input: { id: "email", text: "Email" },
  Switch: { id: "newsletter", text: "Weekly newsletter" },
} as const;

type ControlName = keyof typeof CONTROLS;

interface Values extends Record<string, unknown> {
  children: string;
  control: ControlName;
  disabled: boolean;
}

const LabelPreview = ({ values }: { values: Values }) => {
  const id = React.useId();
  const label = <Label htmlFor={id}>{values.children || "Label"}</Label>;

  if (values.control === "Input")
    return (
      <div
        className="group flex w-xs flex-col gap-2"
        data-disabled={values.disabled}
      >
        {label}
        <Input
          autoComplete="email"
          disabled={values.disabled}
          id={id}
          placeholder="you@example.com"
          type="email"
        />
      </div>
    );

  const Control = values.control === "Switch" ? Switch : Checkbox;

  return (
    <div className="flex items-center gap-3">
      <Control disabled={values.disabled} id={id} />
      {label}
    </div>
  );
};

export default definePlayground<Values>({
  initial: {
    children: CONTROLS.Checkbox.text,
    control: "Checkbox",
    disabled: false,
  },
  controls: {
    children: {
      kind: "custom",
      render: ({ id, set, values }) => (
        <div className="flex flex-col gap-3">
          <PlaygroundText
            id={id}
            onChange={children => set({ children })}
            value={values.children}
          />
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-40">
              <PlaygroundSelect
                aria-label="Control"
                id={`${id}-control`}
                onChange={next => {
                  const control = next as ControlName;
                  set({ children: CONTROLS[control].text, control });
                }}
                options={Object.keys(CONTROLS)}
                value={values.control}
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Switch
                checked={values.disabled}
                onCheckedChange={disabled => set({ disabled })}
              />
              Control disabled
            </label>
          </div>
        </div>
      ),
    },
  },
  render: values => <LabelPreview values={values} />,
  code: values => {
    const sample = CONTROLS[values.control];
    const label: JsxNode = {
      name: "Label",
      props: { htmlFor: sample.id },
      children: [values.children || "Label"],
    };

    if (values.control === "Input")
      return {
        name: "div",
        props: {
          className: "group flex flex-col gap-2",
          "data-disabled": values.disabled,
        },
        children: [
          label,
          {
            name: "Input",
            props: { disabled: values.disabled, id: sample.id, type: "email" },
          },
        ],
      };

    return {
      name: "div",
      props: { className: "flex items-center gap-3" },
      children: [
        {
          name: values.control,
          props: { disabled: values.disabled, id: sample.id },
        },
        label,
      ],
    };
  },
});
