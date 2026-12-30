import { CopyButton } from "@vitnode/core/components/ui/copy-button";

import { definePlayground, unlessDefault } from "../shell";

interface Values extends Record<string, unknown> {
  animation: "icon" | "morph";
  children: string;
  content: string;
  delay: number;
  size:
    | "default"
    | "icon"
    | "icon-lg"
    | "icon-sm"
    | "icon-xs"
    | "lg"
    | "sm"
    | "xs";
  variant:
    | "default"
    | "destructive"
    | "ghost"
    | "link"
    | "outline"
    | "secondary"
    | "success"
    | "warning";
}

const isIconSize = (size: Values["size"]) => size.startsWith("icon");

/** The size the button picks on its own when `size` is left out. */
const autoSize = (values: Values) =>
  values.animation === "morph" || values.children ? "default" : "icon";

const preset = (label: string, values: Partial<Values>) => ({
  label,
  values: {
    animation: "morph" as const,
    size: "default" as const,
    variant: "outline" as const,
    ...values,
  },
});

export default definePlayground<Values>({
  initial: {
    animation: "morph",
    children: "",
    content: "pnpm create vitnode-app@canary",
    delay: 2000,
    size: "default",
    variant: "outline",
  },
  presetValues: { children: "" },
  presets: [
    preset("outline", {}),
    preset("default", { variant: "default" }),
    preset("secondary, sm", { size: "sm", variant: "secondary" }),
    preset("icon", { size: "icon" }),
    preset("ghost, icon-sm", { size: "icon-sm", variant: "ghost" }),
  ],
  controls: {
    content: { kind: "text" },
    children: { kind: "text", placeholder: "Copy" },
    animation: { kind: "select" },
    delay: { kind: "number", min: 500, max: 10_000, step: 500 },
    variant: { kind: "select" },
    size: { kind: "select" },
  },
  render: values => (
    <CopyButton
      animation={values.animation}
      aria-label={isIconSize(values.size) ? "Copy install command" : undefined}
      content={values.content}
      delay={values.delay}
      size={values.size}
      variant={values.variant}
    >
      {values.children || undefined}
    </CopyButton>
  ),
  code: values => ({
    name: "CopyButton",
    props: {
      "aria-label": isIconSize(values.size)
        ? "Copy install command"
        : undefined,
      animation: unlessDefault(values.animation, "morph"),
      content: values.content,
      delay: unlessDefault(values.delay, 2000),
      variant: unlessDefault(values.variant, "outline"),
      size: unlessDefault(values.size, autoSize(values)),
    },
    children: [values.children || undefined],
  }),
});
