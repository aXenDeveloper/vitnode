import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@vitnode/core/components/ui/field";
import { Switch } from "@vitnode/core/components/ui/switch";
import React from "react";

import { definePlayground, unlessDefault } from "../shell";

interface Values extends Record<string, unknown> {
  "aria-invalid": boolean;
  defaultChecked: boolean;
  disabled: boolean;
  size: "default" | "sm";
  /** Presets show the switch with its label only. */
  thumbnail: boolean;
}

const LABEL = "Weekly digest";
const DESCRIPTION = "Top threads, every Monday morning.";
const ERROR = "Confirm your email to get the digest.";

const SwitchPreview = ({ values }: { values: Values }) => {
  const id = React.useId();
  const invalid = values["aria-invalid"];
  const control = (
    <Switch
      aria-describedby={values.thumbnail ? undefined : `${id}-details`}
      aria-invalid={invalid || undefined}
      defaultChecked={values.defaultChecked}
      disabled={values.disabled}
      id={id}
      // A new default only applies to a fresh switch.
      key={String(values.defaultChecked)}
      size={values.size}
    />
  );

  if (values.thumbnail)
    return (
      <Field orientation="horizontal">
        {control}
        <FieldLabel htmlFor={id}>{LABEL}</FieldLabel>
      </Field>
    );

  return (
    <Field
      className="w-sm"
      data-disabled={values.disabled}
      data-invalid={invalid}
      orientation="horizontal"
    >
      <FieldContent>
        <FieldLabel htmlFor={id}>{LABEL}</FieldLabel>
        {invalid ? (
          <FieldError id={`${id}-details`}>{ERROR}</FieldError>
        ) : (
          <FieldDescription id={`${id}-details`}>
            {DESCRIPTION}
          </FieldDescription>
        )}
      </FieldContent>
      {control}
    </Field>
  );
};

export default definePlayground<Values>({
  initial: {
    "aria-invalid": false,
    defaultChecked: true,
    disabled: false,
    size: "default",
    thumbnail: false,
  },
  presetValues: { thumbnail: true },
  presets: [
    { label: "default", values: { size: "default" } },
    { label: "sm", values: { size: "sm" } },
  ],
  controls: {
    size: { kind: "select" },
    defaultChecked: { kind: "boolean" },
    disabled: { kind: "boolean" },
    "aria-invalid": { kind: "boolean" },
  },
  render: values => <SwitchPreview values={values} />,
  code: values => {
    const invalid = values["aria-invalid"];

    return {
      name: "Field",
      props: {
        "data-disabled": values.disabled,
        "data-invalid": invalid,
        orientation: "horizontal",
      },
      children: [
        {
          name: "FieldContent",
          children: [
            {
              name: "FieldLabel",
              props: { htmlFor: "digest" },
              children: [LABEL],
            },
            invalid
              ? {
                  name: "FieldError",
                  props: { id: "digest-details" },
                  children: [ERROR],
                }
              : {
                  name: "FieldDescription",
                  props: { id: "digest-details" },
                  children: [DESCRIPTION],
                },
          ],
        },
        {
          name: "Switch",
          props: {
            "aria-describedby": "digest-details",
            "aria-invalid": invalid,
            defaultChecked: values.defaultChecked,
            disabled: values.disabled,
            id: "digest",
            size: unlessDefault(values.size, "default"),
          },
        },
      ],
    };
  },
});
