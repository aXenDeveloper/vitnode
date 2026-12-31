import {
  TextBIcon,
  TextItalicIcon,
  TextUnderlineIcon,
} from "@phosphor-icons/react/ssr";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@vitnode/core/components/ui/toggle-group";

import type { JsxNode } from "../jsx-code";

import { iconWeight } from "../icon-weight";
import { definePlayground, unlessDefault } from "../shell";

/** Several at once suit formatting; one at a time suits a date range. */
const FORMATTING = {
  label: "Text formatting",
  defaultValue: ["bold"],
  items: [
    { Icon: TextBIcon, icon: "TextBIcon", label: "Bold", value: "bold" },
    {
      Icon: TextItalicIcon,
      icon: "TextItalicIcon",
      label: "Italic",
      value: "italic",
    },
    {
      Icon: TextUnderlineIcon,
      icon: "TextUnderlineIcon",
      label: "Underline",
      value: "underline",
    },
  ],
} as const;

const RANGES = {
  label: "Date range",
  defaultValue: ["week"],
  items: [
    { label: "Day", value: "day" },
    { label: "Week", value: "week" },
    { label: "Month", value: "month" },
  ],
} as const;

interface Values extends Record<string, unknown> {
  disabled: boolean;
  multiple: boolean;
  orientation: "horizontal" | "vertical";
  size: "default" | "lg" | "sm";
  spacing: number;
  variant: "default" | "outline";
}

const preset = (
  label: string,
  values: Pick<Values, "multiple" | "orientation" | "spacing">,
) => ({ label, values });

export default definePlayground<Values>({
  initial: {
    disabled: false,
    multiple: true,
    orientation: "horizontal",
    size: "default",
    spacing: 0,
    variant: "outline",
  },
  presetValues: { size: "sm" },
  presets: [
    preset("multiple", {
      multiple: true,
      orientation: "horizontal",
      spacing: 0,
    }),
    preset("single", {
      multiple: false,
      orientation: "horizontal",
      spacing: 0,
    }),
    preset("spacing", {
      multiple: false,
      orientation: "horizontal",
      spacing: 2,
    }),
    preset("vertical", {
      multiple: false,
      orientation: "vertical",
      spacing: 0,
    }),
  ],
  controls: {
    multiple: { kind: "boolean" },
    variant: { kind: "select" },
    size: { kind: "select" },
    spacing: { kind: "number", max: 8, min: 0 },
    orientation: { kind: "select" },
    disabled: { kind: "boolean" },
  },
  render: values => {
    const shared = {
      disabled: values.disabled,
      orientation: values.orientation,
      size: values.size,
      spacing: Math.max(0, values.spacing),
      variant: values.variant,
    };

    if (values.multiple)
      return (
        <ToggleGroup
          {...shared}
          aria-label={FORMATTING.label}
          defaultValue={[...FORMATTING.defaultValue]}
          // A switch between modes starts from that mode's default.
          key="multiple"
          multiple
        >
          {FORMATTING.items.map(({ Icon, icon, label, value }) => (
            <ToggleGroupItem aria-label={label} key={value} value={value}>
              <Icon aria-hidden {...iconWeight(icon)} />
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      );

    return (
      <ToggleGroup
        {...shared}
        aria-label={RANGES.label}
        defaultValue={[...RANGES.defaultValue]}
        key="single"
      >
        {RANGES.items.map(({ label, value }) => (
          <ToggleGroupItem key={value} value={value}>
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    );
  },
  code: values => {
    const set = values.multiple ? FORMATTING : RANGES;

    return {
      name: "ToggleGroup",
      props: {
        "aria-label": set.label,
        defaultValue: { expression: `['${set.defaultValue[0]}']` },
        disabled: values.disabled,
        multiple: values.multiple,
        orientation: unlessDefault(values.orientation, "horizontal"),
        size: unlessDefault(values.size, "default"),
        spacing: unlessDefault(values.spacing, 0),
        variant: unlessDefault(values.variant, "default"),
      },
      children: values.multiple
        ? FORMATTING.items.map((item): JsxNode => ({
            name: "ToggleGroupItem",
            props: { "aria-label": item.label, value: item.value },
            children: [
              {
                name: item.icon,
                props: { "aria-hidden": true, ...iconWeight(item.icon) },
              },
            ],
          }))
        : RANGES.items.map((item): JsxNode => ({
            name: "ToggleGroupItem",
            props: { value: item.value },
            children: [item.label],
          })),
    };
  },
});
