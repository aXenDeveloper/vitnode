import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { TextReveal } from "@vitnode/core/components/ui/text-animation";
import React from "react";

import { definePlayground, unlessDefault } from "../shell";
import { textFields } from "../text-fields";

interface Values extends Record<string, unknown> {
  blur: number;
  delay: number;
  firstLine: string;
  once: boolean;
  secondLine: string;
  split: "char" | "word";
  stagger: number;
  startOnView: boolean;
  yOffset: string;
}

const CLASS_NAME = "text-3xl font-semibold tracking-tight text-balance";

const textOf = (values: Values) => {
  const lines = [values.firstLine, values.secondLine].filter(Boolean);
  if (!lines.length) return "A home for your community.";

  return lines.length === 1 ? lines[0] : lines;
};

const quote = (line: string) =>
  /['\\]/.test(line) ? JSON.stringify(line) : `'${line}'`;

const RevealStage = ({ values }: { values: Values }) => {
  const [replays, setReplays] = React.useState(0);

  return (
    <div className="flex flex-col items-center gap-6 text-center">
      <TextReveal
        as="h2"
        blur={values.blur}
        className={CLASS_NAME}
        delay={values.delay}
        // Any change plays the reveal again, so the new values show right away.
        key={`${replays}-${JSON.stringify(values)}`}
        once={values.once}
        split={values.split}
        stagger={values.stagger}
        startOnView={values.startOnView}
        text={textOf(values)}
        yOffset={values.yOffset || "40%"}
      />
      <Button
        onClick={() => setReplays(count => count + 1)}
        size="sm"
        variant="outline"
      >
        <ArrowCounterClockwiseIcon aria-hidden />
        Replay
      </Button>
    </div>
  );
};

export default definePlayground<Values>({
  initial: {
    blur: 12,
    delay: 0,
    firstLine: "A home for your",
    once: true,
    secondLine: "community.",
    split: "word",
    stagger: 0.09,
    startOnView: false,
    yOffset: "40%",
  },
  controls: {
    text: textFields<Values>([
      { key: "firstLine", label: "First line" },
      { key: "secondLine", label: "Second line" },
    ]),
    split: { kind: "select" },
    stagger: { kind: "number", min: 0, max: 1, step: 0.01 },
    delay: { kind: "number", min: 0, max: 5, step: 0.1 },
    blur: { kind: "number", min: 0, max: 40, step: 1 },
    yOffset: { kind: "text", placeholder: "40%" },
    startOnView: { kind: "boolean" },
    once: { kind: "boolean", disabled: values => !values.startOnView },
  },
  render: values => <RevealStage values={values} />,
  code: values => {
    const text = textOf(values);

    return {
      name: "TextReveal",
      props: {
        as: "h2",
        blur: unlessDefault(values.blur, 12),
        className: CLASS_NAME,
        delay: unlessDefault(values.delay, 0),
        once:
          values.startOnView && !values.once
            ? { expression: "false" }
            : undefined,
        split: unlessDefault(values.split, "word"),
        stagger: unlessDefault(values.stagger, 0.09),
        startOnView: values.startOnView,
        text: Array.isArray(text)
          ? { expression: `[${text.map(quote).join(", ")}]` }
          : text,
        yOffset: unlessDefault(values.yOffset || "40%", "40%"),
      },
    };
  },
});
