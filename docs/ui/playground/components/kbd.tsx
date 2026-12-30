import { Kbd } from "@vitnode/core/components/ui/kbd";

import { definePlayground, unlessDefault } from "../shell";

interface Values extends Record<string, unknown> {
  keys: string;
  platform: "auto" | "mac" | "other";
  size: "md" | "sm";
}

const shortcut = (values: Values) => {
  const keys = values.keys.trim().split(/\s+/);
  return {
    keys: keys.length === 1 ? keys[0] : keys,
    platform: values.platform === "auto" ? undefined : values.platform,
    size: unlessDefault(values.size, "sm"),
  };
};

export default definePlayground<Values>({
  initial: { keys: "mod K", platform: "auto", size: "sm" },
  presets: [
    {
      label: "Search",
      values: { keys: "mod K", platform: "auto", size: "sm" },
    },
    {
      label: "Mac",
      values: { keys: "mod shift P", platform: "mac", size: "md" },
    },
    {
      label: "Windows",
      values: { keys: "mod shift P", platform: "other", size: "md" },
    },
    { label: "Escape", values: { keys: "esc", platform: "auto", size: "sm" } },
    { label: "Return", values: { keys: "enter", platform: "mac", size: "sm" } },
  ],
  controls: {
    keys: { kind: "text", placeholder: "mod shift P" },
    platform: { kind: "select", options: ["auto", "mac", "other"] },
    size: { kind: "select" },
  },
  render: values => <Kbd {...shortcut(values)} />,
  code: values => {
    const { keys, ...props } = shortcut(values);
    return {
      name: "Kbd",
      props: {
        keys:
          typeof keys === "string"
            ? keys
            : { expression: JSON.stringify(keys) },
        ...props,
      },
    };
  },
});
