import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@vitnode/core/components/ui/field";
import { Textarea } from "@vitnode/core/components/ui/textarea";
import React from "react";

import { definePlayground } from "../shell";

interface Values extends Record<string, unknown> {
  "aria-invalid": boolean;
  disabled: boolean;
  expandable: boolean;
  expandedRows: number;
  maxRows: number;
  minRows: number;
  placeholder: string;
}

const LABEL = "Reply";
const DESCRIPTION = "Markdown works here.";
const ERROR = "Replies need at least 10 characters.";

const TextareaPreview = ({ values }: { values: Values }) => {
  const id = React.useId();
  const invalid = values["aria-invalid"];

  return (
    <Field
      className="w-full max-w-md"
      data-disabled={values.disabled}
      data-invalid={invalid}
    >
      <FieldLabel htmlFor={id}>{LABEL}</FieldLabel>
      <Textarea
        aria-describedby={`${id}-help`}
        aria-invalid={invalid || undefined}
        disabled={values.disabled}
        expandable={values.expandable}
        expandedRows={values.expandedRows}
        id={id}
        maxRows={values.maxRows}
        minRows={values.minRows}
        placeholder={values.placeholder || undefined}
      />
      {invalid ? (
        <FieldError id={`${id}-help`}>{ERROR}</FieldError>
      ) : (
        <FieldDescription id={`${id}-help`}>{DESCRIPTION}</FieldDescription>
      )}
    </Field>
  );
};

export default definePlayground<Values>({
  initial: {
    "aria-invalid": false,
    disabled: false,
    expandable: true,
    expandedRows: 16,
    maxRows: 10,
    minRows: 3,
    placeholder: "Write a reply…",
  },
  presets: [
    { label: "Compact", values: { minRows: 2, maxRows: 4, expandable: false } },
    {
      label: "Expandable",
      values: { minRows: 3, maxRows: 10, expandable: true, expandedRows: 16 },
    },
    {
      label: "Fixed height",
      values: { minRows: 4, maxRows: 4, expandable: false },
    },
  ],
  controls: {
    minRows: { kind: "number", min: 1 },
    maxRows: { kind: "number", min: 1 },
    expandable: { kind: "boolean" },
    expandedRows: {
      kind: "number",
      min: 1,
      disabled: values => !values.expandable,
    },
    placeholder: { kind: "text" },
    disabled: { kind: "boolean" },
    "aria-invalid": { kind: "boolean" },
  },
  render: values => <TextareaPreview values={values} />,
  code: values => {
    const invalid = values["aria-invalid"];
    const helpId = invalid ? "reply-error" : "reply-description";

    return {
      name: "Field",
      props: { "data-disabled": values.disabled, "data-invalid": invalid },
      children: [
        { name: "FieldLabel", props: { htmlFor: "reply" }, children: [LABEL] },
        {
          name: "Textarea",
          props: {
            "aria-describedby": helpId,
            "aria-invalid": invalid,
            disabled: values.disabled,
            expandable: values.expandable,
            expandedRows: values.expandable ? values.expandedRows : undefined,
            id: "reply",
            maxRows: values.maxRows,
            minRows: values.minRows,
            placeholder: values.placeholder || undefined,
          },
        },
        invalid
          ? { name: "FieldError", props: { id: helpId }, children: [ERROR] }
          : {
              name: "FieldDescription",
              props: { id: helpId },
              children: [DESCRIPTION],
            },
      ],
    };
  },
});
