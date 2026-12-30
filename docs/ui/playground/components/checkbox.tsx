import { Checkbox } from "@vitnode/core/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@vitnode/core/components/ui/field";
import React from "react";

import { definePlayground } from "../shell";

interface Values extends Record<string, unknown> {
  "aria-invalid": boolean;
  defaultChecked: boolean;
  disabled: boolean;
  indeterminate: boolean;
  thumbnail: boolean;
}

const LABEL = "Select all threads";
const DESCRIPTION = "This applies to the current page.";
const ERROR = "Select at least one thread to continue.";

const CheckboxPreview = ({
  set,
  values,
}: {
  set: (patch: Partial<Values>) => void;
  values: Values;
}) => {
  const id = React.useId();
  const invalid = values["aria-invalid"];

  if (values.thumbnail) {
    return (
      <div className="p-3">
        <Checkbox
          checked={values.defaultChecked}
          indeterminate={values.indeterminate}
        />
      </div>
    );
  }

  return (
    <Field
      className="w-full max-w-sm"
      data-disabled={values.disabled}
      data-invalid={invalid}
      orientation="horizontal"
    >
      <Checkbox
        aria-describedby={`${id}-details`}
        aria-invalid={invalid || undefined}
        checked={values.defaultChecked}
        disabled={values.disabled}
        id={id}
        indeterminate={values.indeterminate}
        onCheckedChange={checked =>
          set({ defaultChecked: checked, indeterminate: false })
        }
      />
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
    </Field>
  );
};

export default definePlayground<Values>({
  initial: {
    "aria-invalid": false,
    defaultChecked: true,
    disabled: false,
    indeterminate: false,
    thumbnail: false,
  },
  presetValues: { thumbnail: true },
  presets: [
    {
      label: "Unchecked",
      values: { defaultChecked: false, indeterminate: false },
    },
    {
      label: "Checked",
      values: { defaultChecked: true, indeterminate: false },
    },
    { label: "Mixed", values: { defaultChecked: false, indeterminate: true } },
  ],
  controls: {
    defaultChecked: { kind: "boolean" },
    indeterminate: { kind: "boolean" },
    disabled: { kind: "boolean" },
    "aria-invalid": { kind: "boolean" },
  },
  render: (values, set) => <CheckboxPreview set={set} values={values} />,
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
          name: "Checkbox",
          props: {
            "aria-describedby": "threads-details",
            "aria-invalid": invalid,
            defaultChecked: values.defaultChecked,
            disabled: values.disabled,
            id: "threads",
            indeterminate: values.indeterminate,
          },
        },
        {
          name: "FieldContent",
          children: [
            {
              name: "FieldLabel",
              props: { htmlFor: "threads" },
              children: [LABEL],
            },
            invalid
              ? {
                  name: "FieldError",
                  props: { id: "threads-details" },
                  children: [ERROR],
                }
              : {
                  name: "FieldDescription",
                  props: { id: "threads-details" },
                  children: [DESCRIPTION],
                },
          ],
        },
      ],
    };
  },
});
