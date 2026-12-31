import { TagInput } from "@vitnode/core/components/ui/tag-input";

import { definePlayground } from "../shell";

interface Values extends Record<string, unknown> {
  avatar: boolean;
  disabled: boolean;
  max: number;
  readOnly: boolean;
  splitOnSpace: boolean;
}

const defaults = (avatar: boolean) =>
  avatar ? ["Mira", "Jan"] : ["Design", "Open source"];

export default definePlayground<Values>({
  initial: {
    avatar: false,
    disabled: false,
    max: 6,
    readOnly: false,
    splitOnSpace: false,
  },
  presets: [
    { label: "Topics", values: { avatar: false, splitOnSpace: false } },
    { label: "People", values: { avatar: true, splitOnSpace: true } },
  ],
  controls: {
    avatar: { kind: "boolean" },
    disabled: { kind: "boolean" },
    readOnly: { kind: "boolean" },
    splitOnSpace: { kind: "boolean" },
    max: { kind: "number", min: 2, max: 12, step: 1 },
  },
  render: values => (
    <TagInput
      {...values}
      className="w-full max-w-md"
      defaultValue={defaults(values.avatar)}
      key={String(values.avatar)}
      label={values.avatar ? "People" : "Topics"}
    />
  ),
  code: values => ({
    name: "TagInput",
    props: {
      ...values,
      defaultValue: { expression: JSON.stringify(defaults(values.avatar)) },
      label: values.avatar ? "People" : "Topics",
    },
  }),
});
