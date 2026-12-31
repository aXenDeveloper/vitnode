import {
  BellIcon,
  BookmarkIcon,
  EyeSlashIcon,
  LockIcon,
  PushPinIcon,
  TextBIcon,
} from "@phosphor-icons/react/ssr";
import { Toggle } from "@vitnode/core/components/ui/toggle";

import { iconText } from "../icon-text";
import { definePlayground, unlessDefault } from "../shell";

/** Each icon with the name an icon-only toggle announces. */
const ICONS = {
  BellIcon: { Icon: BellIcon, label: "Watch thread" },
  TextBIcon: { Icon: TextBIcon, label: "Bold" },
  BookmarkIcon: { Icon: BookmarkIcon, label: "Bookmark" },
  EyeSlashIcon: { Icon: EyeSlashIcon, label: "Hide spoilers" },
  LockIcon: { Icon: LockIcon, label: "Lock topic" },
  PushPinIcon: { Icon: PushPinIcon, label: "Pin topic" },
};

type IconName = "none" | keyof typeof ICONS;

interface Values extends Record<string, unknown> {
  children: string;
  defaultPressed: boolean;
  disabled: boolean;
  icon: IconName;
  size: "default" | "lg" | "sm";
  variant: "default" | "outline";
}

const preset = (
  label: string,
  variant: Values["variant"],
  size: Values["size"],
) => ({ label, values: { size, variant } });

/** With no text the icon carries the toggle, so it needs an aria-label. */
const ariaLabelOf = (values: Values) =>
  values.children || values.icon === "none"
    ? undefined
    : ICONS[values.icon].label;

export default definePlayground<Values>({
  initial: {
    children: "Watch thread",
    defaultPressed: true,
    disabled: false,
    icon: "BellIcon",
    size: "default",
    variant: "outline",
  },
  presets: [
    preset("default", "default", "default"),
    preset("outline", "outline", "default"),
    preset("sm", "outline", "sm"),
    preset("lg", "outline", "lg"),
  ],
  controls: {
    variant: { kind: "select" },
    size: { kind: "select" },
    children: iconText({
      icons: ICONS,
      label: "Toggle icon",
      placeholder: "Empty for an icon-only toggle",
    }),
    defaultPressed: { kind: "boolean" },
    disabled: { kind: "boolean" },
  },
  render: values => {
    const Icon = values.icon === "none" ? null : ICONS[values.icon].Icon;
    const text = values.children || (Icon ? "" : "Watch thread");

    return (
      <Toggle
        aria-label={ariaLabelOf(values)}
        defaultPressed={values.defaultPressed}
        disabled={values.disabled}
        // A new default only applies to a fresh toggle.
        key={String(values.defaultPressed)}
        size={values.size}
        variant={values.variant}
      >
        {Icon ? (
          <Icon
            aria-hidden
            data-icon={text ? "inline-start" : undefined}
            weight="duotone"
          />
        ) : null}
        {text}
      </Toggle>
    );
  },
  code: values => {
    const text =
      values.children || (values.icon === "none" ? "Watch thread" : "");

    return {
      name: "Toggle",
      props: {
        "aria-label": ariaLabelOf(values),
        defaultPressed: values.defaultPressed,
        disabled: values.disabled,
        size: unlessDefault(values.size, "default"),
        variant: unlessDefault(values.variant, "default"),
      },
      children: [
        values.icon !== "none" && {
          name: values.icon,
          props: {
            "aria-hidden": true,
            "data-icon": text ? "inline-start" : undefined,
            weight: "duotone",
          },
        },
        text,
      ],
    };
  },
});
