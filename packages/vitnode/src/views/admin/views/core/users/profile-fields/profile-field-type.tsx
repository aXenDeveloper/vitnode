import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import type { ProfileFieldType } from "@vitnode/api/lib/profile-fields/contract";

import {
  CalendarBlankIcon,
  CheckIcon,
  HashIcon,
  LinkIcon,
  ListChecksIcon,
  RadioButtonIcon,
  TextAlignLeftIcon,
  TextTIcon,
  ToggleRightIcon,
} from "@phosphor-icons/react/ssr";
import { PROFILE_FIELD_TYPES } from "@vitnode/api/lib/profile-fields/contract";
import { cn } from "cn";
import { useId } from "react";
import { useTranslations } from "use-intl";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";

import { FormMessage } from "@/components/ui/form";
import { lineIcon } from "@/lib/line-icon";

export const PROFILE_FIELD_ICONS: Record<ProfileFieldType, PhosphorIcon> = {
  text: lineIcon(TextTIcon),
  textarea: lineIcon(TextAlignLeftIcon),
  integer: lineIcon(HashIcon),
  date: CalendarBlankIcon,
  url: LinkIcon,
  checkbox: ToggleRightIcon,
  select: RadioButtonIcon,
  multiselect: ListChecksIcon,
};

/** Show every type, including those locked by existing answers. */
export const ProfileFieldTypePicker = ({
  field,
  types,
}: ItemAutoFormComponentProps & { types: ProfileFieldType[] }) => {
  const t = useTranslations("admin.profile_fields");
  const hintId = useId();
  const restricted = types.length < PROFILE_FIELD_TYPES.length;

  return (
    <fieldset
      aria-describedby={restricted ? hintId : undefined}
      className="min-w-0"
    >
      <legend className="px-2 pb-3 text-sm font-semibold">
        {t("form.type")}
      </legend>
      <div className="grid grid-cols-2 gap-1 md:grid-cols-1">
        {PROFILE_FIELD_TYPES.map(value => {
          const Icon = PROFILE_FIELD_ICONS[value];
          const selected = field.value === value;
          return (
            <label
              className={cn(
                "has-focus-visible:ring-ring flex min-h-11 min-w-0 items-center gap-1.5 rounded-xl p-2 text-sm font-medium has-focus-visible:ring-2 sm:gap-2 sm:px-3",
                "has-enabled:cursor-pointer has-disabled:cursor-not-allowed has-disabled:opacity-45 motion-safe:duration-150 motion-safe:ease-out motion-safe:not-has-focus-visible:transition-[background-color,scale] motion-safe:has-enabled:active:scale-98",
                selected
                  ? "bg-background text-foreground ring-foreground/10 shadow-sm ring-1"
                  : "text-muted-foreground has-enabled:hover:bg-muted has-enabled:hover:text-foreground",
              )}
              key={value}
            >
              <input
                checked={selected}
                className="sr-only"
                disabled={!types.includes(value)}
                name={field.name}
                onBlur={field.onBlur}
                onChange={() => field.onChange(value)}
                type="radio"
                value={value}
              />
              <Icon
                aria-hidden
                className="size-4 shrink-0 sm:size-5"
                weight="duotone"
              />
              <span className="wrap-anywhere">{t(`types.${value}`)}</span>
              <CheckIcon
                aria-hidden
                className={cn(
                  "ms-auto size-3.5 shrink-0 sm:size-4",
                  !selected && "invisible",
                )}
              />
            </label>
          );
        })}
      </div>
      {restricted ? (
        <p
          className="text-muted-foreground px-2 pt-3 text-sm leading-relaxed"
          id={hintId}
        >
          {t("form.type_locked_tip")}
        </p>
      ) : null}
      <FormMessage />
    </fieldset>
  );
};
