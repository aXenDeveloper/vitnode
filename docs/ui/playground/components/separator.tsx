import { Separator } from "@vitnode/core/components/ui/separator";

import { definePlayground, unlessDefault } from "../shell";

interface Values extends Record<string, unknown> {
  decorative: boolean;
  label: string;
  orientation: "horizontal" | "vertical";
  thumbnail: boolean;
}

const layout = (orientation: Values["orientation"]) =>
  orientation === "vertical"
    ? "flex items-center gap-3 text-sm"
    : "flex w-80 max-w-full flex-col items-center gap-3 text-sm";

export default definePlayground<Values>({
  initial: {
    decorative: true,
    label: "or",
    orientation: "horizontal",
    thumbnail: false,
  },
  presetValues: { thumbnail: true },
  presets: [
    { label: "Horizontal", values: { label: "", orientation: "horizontal" } },
    {
      label: "With a label",
      values: { label: "or", orientation: "horizontal" },
    },
    { label: "Vertical", values: { label: "", orientation: "vertical" } },
  ],
  controls: {
    orientation: { kind: "select" },
    label: {
      kind: "text",
      placeholder: "or",
      disabled: ({ orientation }) => orientation === "vertical",
    },
    decorative: { kind: "boolean" },
  },
  render: ({ decorative, label, orientation, thumbnail }) => {
    const separator = (
      <Separator
        decorative={decorative}
        label={label}
        orientation={orientation}
      />
    );

    if (thumbnail)
      return (
        <div className="flex h-8 w-24 items-center justify-center">
          {separator}
        </div>
      );

    return (
      <div className={layout(orientation)}>
        <span>Email</span>
        {separator}
        <span>Passkey</span>
      </div>
    );
  },
  code: ({ decorative, label, orientation }) => ({
    name: "div",
    props: { className: layout(orientation) },
    children: [
      { name: "span", children: ["Email"] },
      {
        name: "Separator",
        props: {
          decorative: !decorative && { expression: "false" },
          label: orientation === "horizontal" ? label || undefined : undefined,
          orientation: unlessDefault(orientation, "horizontal"),
        },
      },
      { name: "span", children: ["Passkey"] },
    ],
  }),
});
