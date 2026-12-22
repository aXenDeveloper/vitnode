import type {
  EmojiIconValue,
  PhosphorIconWeight,
} from "@vitnode/api/lib/emoji-icon";

import { XIcon } from "@phosphor-icons/react/ssr";
import { humanizeIconName } from "@vitnode/api/lib/emoji-icon";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { EmojiIconPickerKind } from "./emoji-icon-picker-kinds";

import { Button } from "./button";
import { EmojiIcon } from "./emoji-icon";
import { EMOJI_ICON_PICKER_KINDS } from "./emoji-icon-picker-kinds";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { Spinner } from "./spinner";

export type { EmojiIconPickerKind } from "./emoji-icon-picker-kinds";

const EmojiIconPickerPanel = React.lazy(async () =>
  import("./emoji-icon-picker-panel").then(module => ({
    default: module.EmojiIconPickerPanel,
  })),
);

/**
 * An outline button that opens a picker for an emoji or a Phosphor icon. Calls
 * `onChange` with the picked value and closes; `allowRemove` adds a remove
 * button that calls it with `undefined`. Shows `placeholder`, else the
 * translated "Pick an emoji or icon", while empty.
 */
export const EmojiIconPicker = ({
  allow = EMOJI_ICON_PICKER_KINDS,
  allowRemove,
  className,
  iconWeights,
  icons,
  onChange,
  placeholder,
  value,
  ...props
}: Omit<React.ComponentProps<"button">, "children" | "onChange" | "value"> & {
  /** Which tabs the panel offers. One kind renders that picker on its own. */
  allow?: readonly EmojiIconPickerKind[];
  allowRemove?: boolean;
  /** Only offer these Phosphor icons (kebab-case names) in the icon tab. */
  icons?: readonly string[];
  /**
   * The icon weights to choose from, default `duotone` and `regular`. Pass
   * `["duotone"]` when the saved value keeps only the icon name.
   */
  iconWeights?: readonly PhosphorIconWeight[];
  onChange: (value: EmojiIconValue | undefined) => void;
  placeholder?: string;
  value?: EmojiIconValue;
}) => {
  const t = useTranslations("core.global.emoji_icon_picker");
  const [open, setOpen] = React.useState(false);

  const canRemove = Boolean(allowRemove) && !!value;

  return (
    <div className={cn("relative flex w-full items-center", className)}>
      <Popover onOpenChange={setOpen} open={open}>
        <PopoverTrigger
          render={
            <Button
              className={cn(
                "w-full justify-start font-normal",
                canRemove && "pe-10",
              )}
              variant="outline"
              {...props}
            />
          }
        >
          {value ? (
            <EmojiIcon className="size-4.5 text-base" value={value} />
          ) : (
            <span
              aria-hidden
              className="border-input size-4.5 shrink-0 rounded-sm border border-dashed"
            />
          )}

          <span className={cn("truncate", !value && "text-muted-foreground")}>
            {value?.type === "icon" && humanizeIconName(value.value)}
            {!value && (placeholder ?? t("placeholder"))}
          </span>
        </PopoverTrigger>

        <PopoverContent className="w-76 gap-0 overflow-x-hidden p-0">
          <React.Suspense
            fallback={
              <div
                className={cn(
                  "flex items-center justify-center",
                  allow.length > 1 ? "h-108" : "h-94",
                )}
              >
                <div className="flex items-center justify-center">
                  <Spinner size="xl" />
                </div>
              </div>
            }
          >
            <EmojiIconPickerPanel
              allow={allow}
              icons={icons}
              iconWeights={iconWeights}
              onChange={next => {
                onChange(next);

                if (next) setOpen(false);
              }}
              value={value}
            />
          </React.Suspense>
        </PopoverContent>
      </Popover>

      {canRemove ? (
        <Button
          aria-label={t("remove")}
          className="text-muted-foreground absolute end-1 size-7 after:absolute after:-inset-1 pointer-coarse:after:-inset-2"
          onClick={() => onChange(undefined)}
          size="icon"
          type="button"
          variant="ghost"
        >
          <XIcon aria-hidden />
        </Button>
      ) : null}
    </div>
  );
};
