import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
} from "@vitnode/core/components/ui/field";
import {
  RadioGroup,
  RadioGroupItem,
} from "@vitnode/core/components/ui/radio-group";
import React from "react";

import type { JsxNode } from "../jsx-code";

import { definePlayground } from "../shell";

const OPTIONS = [
  {
    value: "latest",
    label: "Latest activity",
    description: "New replies float up.",
  },
  { value: "top", label: "Most liked" },
  {
    value: "unanswered",
    label: "Unanswered first",
    description: "Threads nobody has replied to yet.",
  },
] as const;

type Option = (typeof OPTIONS)[number];

interface Values extends Record<string, unknown> {
  defaultValue: Option["value"];
  disabled: boolean;
}

const descriptionOf = (option: Option) =>
  "description" in option ? option.description : undefined;

const RadioGroupPreview = ({ values }: { values: Values }) => {
  const id = React.useId();

  return (
    <RadioGroup
      aria-label="Default sort"
      className="w-sm"
      defaultValue={values.defaultValue}
      disabled={values.disabled}
      // A new default only applies to a fresh group.
      key={values.defaultValue}
    >
      {OPTIONS.map(option => {
        const description = descriptionOf(option);
        const itemId = `${id}-${option.value}`;
        const label = <FieldLabel htmlFor={itemId}>{option.label}</FieldLabel>;

        return (
          <Field
            data-disabled={values.disabled}
            key={option.value}
            orientation="horizontal"
          >
            <RadioGroupItem id={itemId} value={option.value} />
            {description ? (
              <FieldContent>
                {label}
                <FieldDescription>{description}</FieldDescription>
              </FieldContent>
            ) : (
              label
            )}
          </Field>
        );
      })}
    </RadioGroup>
  );
};

export default definePlayground<Values>({
  initial: { defaultValue: "latest", disabled: false },
  controls: {
    defaultValue: {
      kind: "select",
      options: OPTIONS.map(option => option.value),
    },
    disabled: { kind: "boolean" },
  },
  render: values => <RadioGroupPreview values={values} />,
  code: values => ({
    name: "RadioGroup",
    props: {
      "aria-label": "Default sort",
      defaultValue: values.defaultValue,
      disabled: values.disabled,
    },
    children: OPTIONS.map((option): JsxNode => {
      const description = descriptionOf(option);
      const label: JsxNode = {
        name: "FieldLabel",
        props: { htmlFor: option.value },
        children: [option.label],
      };

      return {
        name: "Field",
        props: { "data-disabled": values.disabled, orientation: "horizontal" },
        children: [
          {
            name: "RadioGroupItem",
            props: { id: option.value, value: option.value },
          },
          description
            ? {
                name: "FieldContent",
                children: [
                  label,
                  { name: "FieldDescription", children: [description] },
                ],
              }
            : label,
        ],
      };
    }),
  }),
});
