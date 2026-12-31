import { CopyIcon, MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
} from "@vitnode/core/components/ui/input-group";
import { Kbd } from "@vitnode/core/components/ui/kbd";

import type { JsxNode } from "../jsx-code";

import {
  definePlayground,
  PlaygroundSelect,
  PlaygroundText,
  unlessDefault,
} from "../shell";

type Addon = "button" | "icon" | "kbd" | "text";

interface Values extends Record<string, unknown> {
  addon: Addon;
  align: "block-end" | "block-start" | "inline-end" | "inline-start";
  compact: boolean;
  control: "InputGroupInput" | "InputGroupTextarea";
  disabled: boolean;
  label: string;
  placeholder: string;
  size: "icon-sm" | "icon-xs" | "sm" | "xs";
  text: string;
}

const isIconSize = (size: Values["size"]) => size.startsWith("icon");

const preset = (label: string, values: Partial<Values>) => ({
  label,
  values: {
    addon: "icon",
    align: "inline-start",
    control: "InputGroupInput",
    disabled: false,
    size: "xs",
    text: "",
    ...values,
  } satisfies Partial<Values>,
});

const addonCode = (values: Values): JsxNode | string => {
  switch (values.addon) {
    case "button": {
      const iconOnly = isIconSize(values.size);
      return {
        name: "InputGroupButton",
        props: {
          "aria-label": iconOnly ? values.text || "Copy" : undefined,
          size: unlessDefault(values.size, "xs"),
        },
        children: [
          iconOnly
            ? {
                name: "CopyIcon",
                props: { "aria-hidden": true, weight: "duotone" },
              }
            : values.text || "Copy",
        ],
      };
    }
    case "icon":
      return {
        name: "MagnifyingGlassIcon",
        props: { "aria-hidden": true, weight: "duotone" },
      };
    case "kbd":
      return { name: "Kbd", children: [values.text || "/"] };
    case "text":
      return { name: "InputGroupText", children: [values.text || "https://"] };
  }
};

const AddonContent = ({ values }: { values: Values }) => {
  switch (values.addon) {
    case "button":
      return isIconSize(values.size) ? (
        <InputGroupButton
          aria-label={values.text || "Copy"}
          disabled={values.disabled}
          size={values.size}
        >
          <CopyIcon aria-hidden weight="duotone" />
        </InputGroupButton>
      ) : (
        <InputGroupButton disabled={values.disabled} size={values.size}>
          {values.text || "Copy"}
        </InputGroupButton>
      );
    case "icon":
      return <MagnifyingGlassIcon aria-hidden weight="duotone" />;
    case "kbd":
      return <Kbd>{values.text || "/"}</Kbd>;
    case "text":
      return (
        <InputGroupText className="tabular-nums">
          {values.text || "https://"}
        </InputGroupText>
      );
  }
};

export default definePlayground<Values>({
  initial: {
    addon: "icon",
    align: "inline-start",
    compact: false,
    control: "InputGroupInput",
    disabled: false,
    label: "Search threads",
    placeholder: "Search threads",
    size: "xs",
    text: "",
  },
  presetValues: { compact: true },
  presets: [
    preset("icon", { placeholder: "Search threads" }),
    preset("text", {
      addon: "text",
      placeholder: "night-owls",
      text: "https://",
    }),
    preset("kbd", {
      addon: "kbd",
      align: "inline-end",
      placeholder: "Search threads",
      text: "/",
    }),
    preset("button", {
      addon: "button",
      align: "inline-end",
      placeholder: "vitnode.com/invite/k3x9",
      size: "icon-xs",
      text: "Copy invite link",
    }),
    preset("block-end", {
      addon: "text",
      align: "block-end",
      control: "InputGroupTextarea",
      placeholder: "Describe the issue",
      text: "0 of 500 characters",
    }),
  ],
  controls: {
    control: { kind: "select" },
    align: { kind: "select" },
    children: {
      kind: "custom",
      render: ({ id, set, values }) => (
        <div className="flex flex-wrap gap-2">
          <div className="w-40">
            <PlaygroundSelect
              id={id}
              onChange={addon => set({ addon: addon as Addon })}
              options={["icon", "text", "kbd", "button"]}
              value={values.addon}
            />
          </div>
          <PlaygroundText
            className="w-56"
            disabled={values.addon === "icon"}
            id={`${id}-text`}
            onChange={text => set({ text })}
            placeholder={values.addon === "button" ? "Copy" : "https://"}
            value={values.text}
          />
        </div>
      ),
    },
    size: {
      kind: "select",
      disabled: values => values.addon !== "button",
    },
    placeholder: { kind: "text" },
    disabled: { kind: "boolean" },
  },
  render: values => {
    const ariaLabel = values.placeholder || values.label;
    const control =
      values.control === "InputGroupTextarea" ? (
        <InputGroupTextarea
          aria-label={ariaLabel}
          className="min-h-16"
          disabled={values.disabled}
          placeholder={values.placeholder}
          rows={3}
        />
      ) : (
        <InputGroupInput
          aria-label={ariaLabel}
          disabled={values.disabled}
          placeholder={values.placeholder}
        />
      );

    return (
      <div className={values.compact ? "w-60" : "w-96"}>
        <InputGroup>
          {control}
          <InputGroupAddon align={values.align}>
            <AddonContent values={values} />
          </InputGroupAddon>
        </InputGroup>
      </div>
    );
  },
  code: values => ({
    name: "InputGroup",
    children: [
      {
        name: values.control,
        props: {
          "aria-label": values.placeholder || values.label,
          placeholder: values.placeholder || undefined,
          rows: values.control === "InputGroupTextarea" ? 3 : undefined,
          disabled: values.disabled,
        },
      },
      {
        name: "InputGroupAddon",
        props: { align: unlessDefault(values.align, "inline-start") },
        children: [addonCode(values)],
      },
    ],
  }),
});
