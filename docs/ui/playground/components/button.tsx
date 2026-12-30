import {
  ArrowBendUpLeftIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  EyeIcon,
  PaperPlaneTiltIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";

import { iconText } from "../icon-text";
import { iconWeight } from "../icon-weight";
import { definePlayground, unlessDefault } from "../shell";

const ICONS = {
  ArrowRightIcon,
  CheckCircleIcon,
  EyeIcon,
  PencilIcon,
  PlusIcon,
  ArrowBendUpLeftIcon,
  PaperPlaneTiltIcon,
  TrashIcon,
  WarningIcon,
};

type IconName = "none" | keyof typeof ICONS;

interface Values extends Record<string, unknown> {
  children: string;
  disabled: boolean;
  disabledTooltip: string;
  icon: IconName;
  iconPosition: "end" | "start";
  isLoading: boolean;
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

type IconSize = Extract<Values["size"], `icon${string}`>;

const isIconSize = (size: Values["size"]): size is IconSize =>
  size.startsWith("icon");

const preset = (
  variant: Values["variant"],
  children: string,
  icon: IconName,
  iconPosition: Values["iconPosition"] = "start",
) => ({ label: variant, values: { children, icon, iconPosition, variant } });

export default definePlayground<Values>({
  initial: {
    children: "Post reply",
    disabled: false,
    disabledTooltip: "",
    icon: "PaperPlaneTiltIcon",
    iconPosition: "start",
    isLoading: false,
    size: "default",
    variant: "default",
  },
  presetValues: { size: "sm" },
  presets: [
    preset("default", "Post reply", "PaperPlaneTiltIcon"),
    preset("secondary", "Edit", "PencilIcon"),
    preset("outline", "Preview", "EyeIcon"),
    preset("ghost", "Quote", "ArrowBendUpLeftIcon"),
    preset("link", "View thread", "ArrowRightIcon", "end"),
    preset("success", "Approve", "CheckCircleIcon"),
    preset("warning", "Unpublish", "WarningIcon"),
    preset("destructive", "Delete", "TrashIcon"),
  ],
  controls: {
    variant: { kind: "select" },
    size: { kind: "select" },
    children: iconText({
      icons: ICONS,
      isPositionFixed: values => isIconSize(values.size),
      label: "Button icon",
    }),
    isLoading: { kind: "boolean" },
    disabled: { kind: "boolean" },
    disabledTooltip: {
      kind: "text",
      placeholder: "You need the Publish permission",
      disabled: values => !values.disabled,
    },
  },
  render: values => {
    const Icon = values.icon === "none" ? PlusIcon : ICONS[values.icon];
    const weight = iconWeight(
      values.icon === "none" ? "PlusIcon" : values.icon,
    );
    const label = values.children || "Button";
    const shared = {
      disabled: values.disabled,
      disabledTooltip:
        values.disabled && values.disabledTooltip
          ? values.disabledTooltip
          : undefined,
      isLoading: values.isLoading,
      variant: values.variant,
    };

    if (isIconSize(values.size))
      return (
        <Button {...shared} aria-label={label} size={values.size}>
          <Icon aria-hidden {...weight} />
        </Button>
      );

    const icon =
      values.icon === "none" ? null : <Icon aria-hidden {...weight} />;

    return (
      <Button {...shared} size={values.size}>
        {values.iconPosition === "start" && icon}
        {label}
        {values.iconPosition === "end" && icon}
      </Button>
    );
  },
  code: values => {
    const iconOnly = isIconSize(values.size);
    const label = values.children || "Button";
    const icon =
      values.icon === "none"
        ? iconOnly
          ? {
              name: "PlusIcon",
              props: { "aria-hidden": true },
            }
          : null
        : {
            name: values.icon,
            props: { "aria-hidden": true, ...iconWeight(values.icon) },
          };

    return {
      name: "Button",
      props: {
        "aria-label": iconOnly ? label : undefined,
        variant: unlessDefault(values.variant, "default"),
        size: unlessDefault(values.size, "default"),
        isLoading: values.isLoading,
        disabled: values.disabled,
        disabledTooltip:
          values.disabled && values.disabledTooltip
            ? values.disabledTooltip
            : undefined,
      },
      children: iconOnly
        ? [icon]
        : [
            values.iconPosition === "start" && icon,
            label,
            values.iconPosition === "end" && icon,
          ],
    };
  },
});
