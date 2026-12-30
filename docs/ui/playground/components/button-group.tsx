import {
  ArchiveIcon,
  BellSlashIcon,
  ClockIcon,
  FlagIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  ButtonGroup,
  ButtonGroupSeparator,
  ButtonGroupText,
} from "@vitnode/core/components/ui/button-group";
import { Switch } from "@vitnode/core/components/ui/switch";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@vitnode/core/components/ui/toggle-group";
import React from "react";

import type { JsxNode } from "../jsx-code";

import { definePlayground, PlaygroundSelect, unlessDefault } from "../shell";

const BUTTONS = [
  { Icon: ArchiveIcon, icon: "ArchiveIcon", label: "Archive" },
  { Icon: FlagIcon, icon: "FlagIcon", label: "Report" },
  { Icon: ClockIcon, icon: "ClockIcon", label: "Snooze" },
  { Icon: BellSlashIcon, icon: "BellSlashIcon", label: "Mute" },
] as const;

const VARIANTS = ["outline", "secondary", "default", "ghost"] as const;

interface Values extends Record<string, unknown> {
  count: 2 | 3 | 4;
  orientation: "horizontal" | "vertical";
  separator: boolean;
  text: boolean;
  variant: (typeof VARIANTS)[number];
}

const TEXT = "3 selected";

/** The group's parts in order: an optional text segment, then the buttons. */
const partsOf = (values: Values) => {
  const parts: ("separator" | "text" | (typeof BUTTONS)[number])[] = [];
  if (values.text) parts.push("text");
  BUTTONS.slice(0, values.count).forEach((button, index) => {
    if (values.separator && (index > 0 || values.text)) parts.push("separator");
    parts.push(button);
  });

  return parts;
};

/** A separator crosses the group, so it runs the other way. */
const separatorOrientation = (values: Values) =>
  values.orientation === "vertical" ? "horizontal" : undefined;

const SwitchRow = ({
  checked,
  label,
  onCheckedChange,
}: {
  checked: boolean;
  label: React.ReactNode;
  onCheckedChange: (checked: boolean) => void;
}) => (
  <label className="flex items-center gap-2 text-sm">
    <Switch checked={checked} onCheckedChange={onCheckedChange} />
    {label}
  </label>
);

export default definePlayground<Values>({
  initial: {
    count: 3,
    orientation: "horizontal",
    separator: false,
    text: false,
    variant: "outline",
  },
  presets: [
    { label: "horizontal", values: { orientation: "horizontal" } },
    { label: "vertical", values: { orientation: "vertical" } },
  ],
  controls: {
    orientation: { kind: "select" },
    children: {
      kind: "custom",
      render: ({ id, set, values }) => (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <ToggleGroup
              aria-label="Number of buttons"
              onValueChange={(value: string[]) => {
                const next = Number(value[0]);
                if (next === 2 || next === 3 || next === 4)
                  set({ count: next });
              }}
              value={[String(values.count)]}
            >
              <ToggleGroupItem value="2">2</ToggleGroupItem>
              <ToggleGroupItem value="3">3</ToggleGroupItem>
              <ToggleGroupItem value="4">4</ToggleGroupItem>
            </ToggleGroup>
            <div className="w-40">
              <PlaygroundSelect
                id={id}
                onChange={variant =>
                  set({ variant: variant as Values["variant"] })
                }
                options={VARIANTS}
                value={values.variant}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            <SwitchRow
              checked={values.separator}
              label={<code className="text-xs">ButtonGroupSeparator</code>}
              onCheckedChange={separator => set({ separator })}
            />
            <SwitchRow
              checked={values.text}
              label={<code className="text-xs">ButtonGroupText</code>}
              onCheckedChange={text => set({ text })}
            />
          </div>
        </div>
      ),
    },
  },
  render: values => (
    <ButtonGroup aria-label="Message actions" orientation={values.orientation}>
      {partsOf(values).map((part, index) => {
        if (part === "text")
          return (
            <ButtonGroupText className="bg-card" key="text">
              {TEXT}
            </ButtonGroupText>
          );
        if (part === "separator")
          return (
            <ButtonGroupSeparator
              // Separators sit between fixed parts and never reorder.
              // oxlint-disable-next-line react/no-array-index-key
              key={`separator-${index}`}
              orientation={separatorOrientation(values)}
            />
          );

        return (
          <Button key={part.label} variant={values.variant}>
            <part.Icon data-icon="inline-start" />
            {part.label}
          </Button>
        );
      })}
    </ButtonGroup>
  ),
  code: values => ({
    name: "ButtonGroup",
    props: {
      "aria-label": "Message actions",
      orientation: values.orientation === "vertical" ? "vertical" : undefined,
    },
    children: partsOf(values).map((part): JsxNode => {
      if (part === "text") return { name: "ButtonGroupText", children: [TEXT] };
      if (part === "separator")
        return {
          name: "ButtonGroupSeparator",
          props: { orientation: separatorOrientation(values) },
        };

      return {
        name: "Button",
        props: { variant: unlessDefault<string>(values.variant, "default") },
        children: [
          {
            name: part.icon,
            props: {
              "aria-hidden": true,
              "data-icon": "inline-start",
              weight: "duotone",
            },
          },
          part.label,
        ],
      };
    }),
  }),
});
