import { cn } from "cn";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { OptionsError } from "@/components/options-error";
import { RoleFormat } from "@/components/role-format";
import {
  Combobox,
  ComboboxChip,
  ComboboxChipList,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import { FormControl } from "@/components/ui/form";
import { Skeleton } from "@/components/ui/skeleton";
import { useAsyncOptions } from "@/hooks/use-async-options";

import type { ItemAutoFormComponentProps } from "../auto-form";
import type { RoleOption, RoleSearch } from "./roles";

import { AsyncPicker } from "../common/async-picker";
import { AutoFormFieldFrame } from "../common/field-frame";
import { roleOptionName } from "./roles";

export type { RoleOption, RoleSearch };
export { roleOptionName };

/** A role as the rest of the app shows it: prefix icon, color, local name. */
const RoleLabel = ({ id, role }: { id: number; role?: RoleOption }) =>
  role ? (
    <RoleFormat
      className={cn("max-w-full", !role.color && "text-foreground")}
      role={role}
    />
  ) : (
    <span className="text-foreground truncate font-medium">{id}</span>
  );

/** What the role field takes. `search` is the whole of its host coupling. */
export type AutoFormRolesProps = ItemAutoFormComponentProps & {
  disabled?: boolean;
  /** Roles that cannot be picked, by id. */
  excludeIds?: number[];
  /** Stores an array of role ids instead of one id. Defaults to `false`. */
  multiple?: boolean;
  placeholder?: string;

  /** Finds roles for the typed text. */
  search: RoleSearch;
  searchPlaceholder?: string;
  /** The roles the field's initial ids belong to, so they show names before any search. */
  selected?: RoleOption[];
};

const isSameRole = (one: RoleOption, other: RoleOption) => one.id === other.id;

/** The chosen roles as chips in the field people search in. */
const RolesCombobox = ({
  disabled,
  ids,
  known,
  onBlur,
  onChange,
  placeholder,
  search,
}: {
  disabled?: boolean;
  ids: number[];
  known: Record<number, RoleOption>;
  onBlur: () => void;
  onChange: (roles: RoleOption[]) => void;
  placeholder: string;
  search: RoleSearch;
}) => {
  const t = useTranslations("core.global");
  const locale = useLocale();
  const anchor = useComboboxAnchor();
  const found = useAsyncOptions(search);
  const nameOf = (role: RoleOption) => roleOptionName(role, locale);

  return (
    <Combobox<RoleOption, true>
      autoHighlight
      disabled={disabled}
      // The server has already searched.
      filter={null}
      isItemEqualToValue={isSameRole}
      items={found.options}
      itemToStringLabel={nameOf}
      multiple
      onInputValueChange={value => {
        void found.search(value);
      }}
      onOpenChange={open => {
        if (open) found.open();
      }}
      onValueChange={onChange}
      value={ids.map(id => known[id] ?? { color: null, id, name: [] })}
    >
      <ComboboxChips ref={anchor}>
        <ComboboxChipList>
          {ids.map(id => (
            <ComboboxChip
              key={id}
              label={known[id] ? nameOf(known[id]) : String(id)}
            >
              <RoleLabel id={id} role={known[id]} />
            </ComboboxChip>
          ))}
        </ComboboxChipList>
        <FormControl>
          <ComboboxChipsInput
            disabled={disabled}
            onBlur={onBlur}
            placeholder={ids.length === 0 ? placeholder : undefined}
          />
        </FormControl>
      </ComboboxChips>
      <ComboboxContent anchor={anchor}>
        {found.hasFailed ? (
          <OptionsError onRetry={found.retry} />
        ) : found.isSearching && found.options.length === 0 ? (
          <div aria-busy="true" className="flex flex-col gap-2 p-2">
            <Skeleton className="h-6 rounded-sm" />
            <Skeleton className="h-6 rounded-sm" />
          </div>
        ) : (
          <>
            <ComboboxEmpty>{t("results_not_found")}</ComboboxEmpty>
            <ComboboxList>
              {(role: RoleOption) => (
                <ComboboxItem key={role.id} value={role}>
                  <RoleLabel id={role.id} role={role} />
                </ComboboxItem>
              )}
            </ComboboxList>
          </>
        )}
      </ComboboxContent>
    </Combobox>
  );
};

/**
 * A role picker for an `AutoForm` field that stores a role id (or `null`), or
 * an array of ids with `multiple`, which shows the chosen roles as chips in
 * the field. Spread the props `AutoForm` passes and add a `label`.
 */
export const AutoFormRoles = ({
  description,
  disabled,
  excludeIds = [],
  field,
  label,
  labelRight,
  multiple = false,
  otherProps,
  placeholder,
  search,
  searchPlaceholder,
  selected = [],
  tip,
}: AutoFormRolesProps) => {
  const t = useTranslations("core.global");
  const [known, setKnown] = React.useState<Record<number, RoleOption>>(() =>
    Object.fromEntries(selected.map(role => [role.id, role])),
  );
  const remember = (roles: RoleOption[]) => {
    setKnown(seen => ({
      ...seen,
      ...Object.fromEntries(roles.map(role => [role.id, role])),
    }));
  };
  const excludedIds = new Set(excludeIds);
  const searchAllowed: RoleSearch = async value =>
    (await search(value)).filter(role => !excludedIds.has(role.id));
  const roleId = typeof field.value === "number" ? field.value : null;

  return (
    <AutoFormFieldFrame
      description={description}
      isOptional={otherProps.isOptional}
      label={label}
      labelRight={labelRight}
      tip={tip}
    >
      {multiple ? (
        <RolesCombobox
          disabled={disabled}
          ids={Array.isArray(field.value) ? (field.value as number[]) : []}
          known={known}
          onBlur={field.onBlur}
          onChange={roles => {
            remember(roles);
            field.onChange(roles.map(role => role.id));
          }}
          placeholder={placeholder ?? searchPlaceholder ?? t("select_options")}
          search={searchAllowed}
        />
      ) : (
        <FormControl>
          <AsyncPicker<RoleOption>
            disabled={disabled}
            invalid={otherProps["aria-invalid"]}
            onSelect={role => {
              remember([role]);
              field.onChange(role.id);
            }}
            renderOption={role => <RoleLabel id={role.id} role={role} />}
            search={searchAllowed}
            searchPlaceholder={searchPlaceholder}
            selectedIds={roleId === null ? [] : [roleId]}
            trigger={
              roleId === null ? (
                <span className="text-muted-foreground truncate">
                  {placeholder ?? t("select_option")}
                </span>
              ) : (
                <RoleLabel id={roleId} role={known[roleId]} />
              )
            }
          />
        </FormControl>
      )}
    </AutoFormFieldFrame>
  );
};
