import { UserIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { Avatar } from "@/components/avatar";
import { FormControl } from "@/components/ui/form";
import { PickerClear } from "@/components/ui/picker-trigger";
import { UserFormat } from "@/components/user-format";

import type { ItemAutoFormComponentProps } from "../auto-form";

import { AsyncPicker } from "../common/async-picker";
import { AutoFormFieldFrame } from "../common/field-frame";

export interface UserOption {
  avatarColor: string;
  id: number;
  name: string;
  nameCode: string;
  role?: UserOptionRole;
}

export interface UserOptionRole {
  color: null | string;
  prefix?: null | string;
}

export type PartialUserOption = Omit<UserOption, "avatarColor" | "nameCode"> &
  Partial<Pick<UserOption, "avatarColor" | "nameCode">>;

const UserOptionName = ({
  className,
  user,
}: {
  className?: string;
  user: PartialUserOption;
}) =>
  user.role ? (
    <UserFormat
      className={className}
      format
      user={{ name: user.name, role: user.role }}
    />
  ) : (
    <span className={cn("truncate", className)}>{user.name}</span>
  );

const UserAvatar = ({
  size,
  user,
}: {
  size: number;
  user: PartialUserOption;
}) =>
  user.avatarColor ? (
    <Avatar
      alt=""
      size={size}
      user={{
        avatarColor: user.avatarColor,
        name: user.name,
        nameCode: user.nameCode ?? "",
      }}
    />
  ) : (
    <span
      aria-hidden
      className="bg-muted text-muted-foreground flex shrink-0 items-center justify-center rounded-full"
      style={{ height: size, width: size }}
    >
      <UserIcon
        aria-hidden
        style={{ height: size * 0.6, width: size * 0.6 }}
        weight="duotone"
      />
    </span>
  );

export const UserOptionRow = ({
  size = 24,
  user,
}: {
  size?: number;
  user: PartialUserOption;
}) => (
  <div className="flex min-w-0 items-center gap-2">
    <UserAvatar size={size} user={user} />
    <UserOptionName className="font-medium" user={user} />
    {!!user.nameCode && (
      <span className="text-muted-foreground truncate text-sm">
        @{user.nameCode}
      </span>
    )}
  </div>
);

/**
 * A user picker for an `AutoForm` field that stores a user id (or `null`).
 * Spread the props `AutoForm` passes and add a `label`.
 */
export const AutoFormUser = ({
  clearable = false,
  description,
  disabled,
  field,
  label,
  labelRight,
  otherProps,
  placeholder,
  search,
  searchPlaceholder,
  selected,
  tip,
}: ItemAutoFormComponentProps & {
  className?: string;
  /** Adds a button that sets the field back to `null`. */
  clearable?: boolean;
  disabled?: boolean;
  placeholder?: string;

  /** Finds users for the typed text. */
  search: (value: string) => Promise<UserOption[]>;
  searchPlaceholder?: string;
  /** The user the field's initial id belongs to, so it shows a name before any search. */
  selected?: null | PartialUserOption;
}) => {
  const t = useTranslations("core.global");
  const [known, setKnown] = React.useState<Record<number, PartialUserOption>>(
    {},
  );

  const value = typeof field.value === "number" ? field.value : null;
  const clearButton = clearable && value !== null && !disabled;
  const current =
    value === null
      ? null
      : (known[value] ?? (selected?.id === value ? selected : null));

  return (
    <AutoFormFieldFrame
      description={description}
      isOptional={otherProps.isOptional}
      label={label}
      labelRight={labelRight}
      tip={tip}
    >
      <div className="relative w-full">
        <FormControl>
          <AsyncPicker<UserOption>
            disabled={disabled}
            invalid={otherProps["aria-invalid"]}
            onSelect={option => {
              setKnown(seen => ({ ...seen, [option.id]: option }));
              field.onChange(option.id);
            }}
            renderOption={option => <UserOptionRow user={option} />}
            search={search}
            searchPlaceholder={searchPlaceholder}
            selectedIds={value === null ? [] : [value]}
            trigger={
              current ? (
                <span
                  className={cn(
                    "flex min-w-0 items-center gap-2",
                    clearButton && "me-8",
                  )}
                >
                  <UserAvatar size={20} user={current} />
                  <UserOptionName user={current} />
                </span>
              ) : (
                <span className="text-muted-foreground truncate">
                  {placeholder ?? t("select_option")}
                </span>
              )
            }
          />
        </FormControl>

        {clearButton && (
          <PickerClear
            label={t("remove")}
            onClear={() => field.onChange(null)}
          />
        )}
      </div>
    </AutoFormFieldFrame>
  );
};
