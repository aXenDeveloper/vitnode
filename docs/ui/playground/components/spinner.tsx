import { Spinner } from "@vitnode/core/components/ui/spinner";

import { definePlayground, unlessDefault } from "../shell";

const COLORS = [
  "none",
  "text-primary",
  "text-success",
  "text-warn",
  "text-destructive",
  "text-muted-foreground",
] as const;

interface Values extends Record<string, unknown> {
  "aria-label": string;
  className: (typeof COLORS)[number];
  size: "default" | "lg" | "sm" | "xl";
}

const preset = (size: Values["size"]) => ({ label: size, values: { size } });

export default definePlayground<Values>({
  initial: {
    "aria-label": "",
    className: "text-primary",
    size: "lg",
  },
  presets: [preset("sm"), preset("default"), preset("lg"), preset("xl")],
  controls: {
    size: { kind: "select" },
    className: { kind: "select", options: COLORS },
    "aria-label": { kind: "text", placeholder: "Searching" },
  },
  render: values => (
    <Spinner
      aria-label={values["aria-label"] || undefined}
      className={values.className === "none" ? undefined : values.className}
      size={values.size}
    />
  ),
  code: values => ({
    name: "Spinner",
    props: {
      size: unlessDefault(values.size, "default"),
      className: values.className === "none" ? undefined : values.className,
      "aria-label": values["aria-label"] || undefined,
    },
  }),
});
