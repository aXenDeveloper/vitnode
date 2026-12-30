import { Input } from "@vitnode/core/components/ui/input";
import { Label } from "@vitnode/core/components/ui/label";
import {
  Progress,
  ProgressLabel,
  ProgressValue,
} from "@vitnode/core/components/ui/progress";
import { Switch } from "@vitnode/core/components/ui/switch";

import { definePlayground, PlaygroundText, unlessDefault } from "../shell";

const FORMATS = {
  decimal: { code: "{ style: 'decimal' }", options: { style: "decimal" } },
  gigabyte: {
    code: "{ style: 'unit', unit: 'gigabyte' }",
    options: { style: "unit", unit: "gigabyte" },
  },
} satisfies Record<string, { code: string; options: Intl.NumberFormatOptions }>;

type FormatName = "none" | keyof typeof FORMATS;

interface Values extends Record<string, unknown> {
  /** Narrows the bar in the presets strip. */
  compact: boolean;
  format: FormatName;
  indeterminate: boolean;
  label: string;
  max: number;
  min: number;
  showValue: boolean;
  value: number;
}

export default definePlayground<Values>({
  initial: {
    compact: false,
    format: "none",
    indeterminate: false,
    label: "Uploading photos",
    max: 100,
    min: 0,
    showValue: true,
    value: 42,
  },
  presetValues: { compact: true },
  presets: [
    {
      label: "Determinate",
      values: {
        indeterminate: false,
        label: "Uploading photos",
        showValue: true,
      },
    },
    {
      label: "Indeterminate",
      values: {
        indeterminate: true,
        label: "Preparing export",
        showValue: false,
      },
    },
  ],
  controls: {
    value: {
      kind: "custom",
      render: ({ id, set, values }) => (
        <div className="flex flex-wrap items-center gap-4">
          <Input
            className="max-w-32 tabular-nums"
            disabled={values.indeterminate}
            id={id}
            inputMode="decimal"
            onChange={event => {
              const next = event.target.valueAsNumber;
              if (!Number.isNaN(next)) set({ value: next });
            }}
            type="number"
            value={values.value}
          />
          <Label htmlFor={`${id}-null`}>
            <Switch
              checked={values.indeterminate}
              id={`${id}-null`}
              onCheckedChange={indeterminate => set({ indeterminate })}
            />
            <span className="font-mono">null</span>
          </Label>
        </div>
      ),
    },
    min: { kind: "number" },
    max: { kind: "number" },
    format: {
      kind: "select",
      options: ["none", ...Object.keys(FORMATS)],
    },
    children: {
      kind: "custom",
      render: ({ id, set, values }) => (
        <div className="flex flex-col gap-3">
          <PlaygroundText
            id={id}
            onChange={label => set({ label })}
            placeholder="ProgressLabel"
            value={values.label}
          />
          <Label htmlFor={`${id}-value`}>
            <Switch
              checked={values.showValue}
              id={`${id}-value`}
              onCheckedChange={showValue => set({ showValue })}
            />
            ProgressValue
          </Label>
        </div>
      ),
    },
  },
  render: values => (
    <Progress
      className={values.compact ? "w-48" : "w-80"}
      format={
        values.format === "none" ? undefined : FORMATS[values.format].options
      }
      max={values.max}
      min={values.min}
      value={values.indeterminate ? null : values.value}
    >
      {values.label ? <ProgressLabel>{values.label}</ProgressLabel> : null}
      {values.showValue ? <ProgressValue /> : null}
    </Progress>
  ),
  code: values => ({
    name: "Progress",
    props: {
      value: {
        expression: values.indeterminate ? "null" : String(values.value),
      },
      min: unlessDefault(values.min, 0),
      max: unlessDefault(values.max, 100),
      format:
        values.format === "none"
          ? undefined
          : { expression: FORMATS[values.format].code },
    },
    children: [
      values.label ? { name: "ProgressLabel", children: [values.label] } : null,
      values.showValue ? { name: "ProgressValue" } : null,
    ],
  }),
});
