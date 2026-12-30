import { Label } from "@vitnode/core/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@vitnode/core/components/ui/select";
import React from "react";

import type { JsxNode } from "../jsx-code";

import { definePlayground, unlessDefault } from "../shell";

const ITEMS = [
  { label: "Everyone", value: "public" },
  { label: "Signed-in members", value: "members" },
  { label: "Staff only", value: "staff" },
] as const;

interface Values extends Record<string, unknown> {
  "aria-invalid": boolean;
  defaultValue: "members" | "none" | "public" | "staff";
  disabled: boolean;
  placeholder: string;
  size: "default" | "sm";
  /** Presets show the trigger alone. */
  thumbnail: boolean;
}

const SelectPreview = ({ values }: { values: Values }) => {
  const labelId = React.useId();
  const defaultValue =
    values.defaultValue === "none" ? undefined : values.defaultValue;
  const select = (
    <Select
      defaultValue={defaultValue}
      disabled={values.disabled}
      items={ITEMS}
      // A new default only applies to a fresh select.
      key={values.defaultValue}
    >
      <SelectTrigger
        aria-invalid={values["aria-invalid"] || undefined}
        aria-label={values.thumbnail ? "Visibility" : undefined}
        aria-labelledby={values.thumbnail ? undefined : labelId}
        className={values.thumbnail ? "w-48" : "w-full"}
        size={values.size}
      >
        <SelectValue placeholder={values.placeholder || undefined} />
      </SelectTrigger>
      <SelectContent>
        {ITEMS.map(item => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  if (values.thumbnail) return select;

  return (
    <div className="flex w-78 max-w-full flex-col gap-2">
      <Label id={labelId}>Visibility</Label>
      {select}
    </div>
  );
};

export default definePlayground<Values>({
  initial: {
    "aria-invalid": false,
    defaultValue: "public",
    disabled: false,
    placeholder: "Pick visibility",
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
    placeholder: { kind: "text" },
    defaultValue: {
      kind: "select",
      options: ["none", ...ITEMS.map(item => item.value)],
    },
    disabled: { kind: "boolean" },
    "aria-invalid": { kind: "boolean" },
  },
  render: values => <SelectPreview values={values} />,
  code: (values): JsxNode[] => [
    {
      name: "Label",
      props: { id: "visibility-label" },
      children: ["Visibility"],
    },
    {
      name: "Select",
      props: {
        defaultValue: unlessDefault<string>(values.defaultValue, "none"),
        disabled: values.disabled,
        items: { expression: "items" },
      },
      children: [
        {
          name: "SelectTrigger",
          props: {
            "aria-invalid": values["aria-invalid"],
            "aria-labelledby": "visibility-label",
            className: "w-full",
            size: unlessDefault(values.size, "default"),
          },
          children: [
            {
              name: "SelectValue",
              props: { placeholder: values.placeholder || undefined },
            },
          ],
        },
        {
          name: "SelectContent",
          children: ITEMS.map(item => ({
            name: "SelectItem",
            props: { value: item.value },
            children: [item.label],
          })),
        },
      ],
    },
  ],
});
