import { Bubble, BubbleContent } from "@vitnode/core/components/ui/bubble";
import { cn } from "cn";

import { definePlayground, unlessDefault } from "../shell";

interface Values extends Record<string, unknown> {
  align: "end" | "start";
  children: string;
  /** Lets each bubble in the presets strip take only the room it needs. */
  compact: boolean;
  variant:
    | "default"
    | "destructive"
    | "ghost"
    | "muted"
    | "outline"
    | "secondary"
    | "tinted";
}

const preset = (variant: Values["variant"], children: string) => ({
  label: variant,
  values: { children, variant },
});

export default definePlayground<Values>({
  initial: {
    align: "start",
    children: "I removed the stale route. You’re welcome.",
    compact: false,
    variant: "default",
  },
  presetValues: { align: "start", compact: true },
  presets: [
    preset("default", "Sent by you"),
    preset("secondary", "A neutral reply"),
    preset("muted", "A quiet aside"),
    preset("tinted", "Soft and primary"),
    preset("outline", "A suggestion"),
    preset("ghost", "An assistant answer"),
    preset("destructive", "Upload failed"),
  ],
  controls: {
    variant: { kind: "select" },
    align: { kind: "select" },
    children: { kind: "text" },
  },
  render: values => (
    <div className={cn("flex flex-col", !values.compact && "w-md")}>
      <Bubble
        align={values.align}
        className={cn(values.compact && "max-w-none")}
        variant={values.variant}
      >
        <BubbleContent>{values.children || "Bubble"}</BubbleContent>
      </Bubble>
    </div>
  ),
  code: values => ({
    name: "Bubble",
    props: {
      align: unlessDefault(values.align, "start"),
      variant: unlessDefault(values.variant, "default"),
    },
    children: [
      { name: "BubbleContent", children: [values.children || "Bubble"] },
    ],
  }),
});
