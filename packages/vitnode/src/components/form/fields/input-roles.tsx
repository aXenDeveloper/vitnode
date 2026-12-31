import { XIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { RoleFormat } from "@/components/role-format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormControl } from "@/components/ui/form";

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

/**
 * A role picker for an `AutoForm` field that stores a role id (or `null`), or
 * an array of ids with `multiple`. Spread the props `AutoForm` passes and add a
 * `label`.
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
  const locale = useLocale();
  const [known, setKnown] = React.useState<Record<number, RoleOption>>(() =>
    Object.fromEntries(selected.map(role => [role.id, role])),
  );

  const ids: number[] = multiple
    ? Array.isArray(field.value)
      ? (field.value as number[])
      : []
    : typeof field.value === "number"
      ? [field.value]
      : [];

  const excludedIds = new Set(excludeIds);

  const nameOf = (id: number): string => {
    const role = known[id];

    return role ? roleOptionName(role, locale) : String(id);
  };

  const remove = (id: number) => {
    field.onChange(multiple ? ids.filter(item => item !== id) : null);
  };

  const picker = (
    <FormControl>
      <AsyncPicker<RoleOption>
        disabled={disabled}
        invalid={otherProps["aria-invalid"]}
        onSelect={option => {
          setKnown(seen => ({ ...seen, [option.id]: option }));

          if (!multiple) {
            field.onChange(option.id);

            return;
          }

          field.onChange(
            ids.includes(option.id)
              ? ids.filter(item => item !== option.id)
              : [...ids, option.id],
          );
        }}
        renderOption={option => <RoleLabel id={option.id} role={option} />}
        search={async value =>
          (await search(value)).filter(role => !excludedIds.has(role.id))
        }
        searchPlaceholder={searchPlaceholder}
        selectedIds={ids}
        trigger={
          !multiple && ids.length > 0 ? (
            <RoleLabel id={ids[0]} role={known[ids[0]]} />
          ) : (
            <span className="text-muted-foreground truncate">
              {placeholder ?? t("select_option")}
            </span>
          )
        }
      />
    </FormControl>
  );

  return (
    <AutoFormFieldFrame
      description={description}
      isOptional={otherProps.isOptional}
      label={label}
      labelRight={labelRight}
      tip={tip}
    >
      {multiple && ids.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {ids.map(id => (
            <li key={id}>
              <Badge className="gap-1 overflow-visible pe-1" variant="outline">
                <RoleLabel id={id} role={known[id]} />
                <Button
                  aria-label={t("remove_named", { name: nameOf(id) })}
                  className="relative size-5 after:absolute after:-inset-1"
                  disabled={disabled}
                  onClick={() => {
                    remove(id);
                  }}
                  size="icon"
                  type="button"
                  variant="ghost"
                >
                  <XIcon aria-hidden />
                </Button>
              </Badge>
            </li>
          ))}
        </ul>
      )}

      {picker}
    </AutoFormFieldFrame>
  );
};
