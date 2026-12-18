import { XIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form";

import type { ItemAutoFormComponentProps } from "../auto-form";
import type { RoleOption, RoleSearch } from "./roles";

import { AsyncPicker } from "../common/async-picker";
import { AutoFormDesc } from "../common/desc";
import { AutoFormLabel } from "../common/label";
import { roleOptionName } from "./roles";

export type { RoleOption, RoleSearch };
export { roleOptionName };

const RoleLabel = ({
  children,
  color,
}: {
  children: React.ReactNode;
  color?: null | string;
}) => (
  <span className="flex min-w-0 items-center gap-2">
    {color ? (
      <span
        aria-hidden="true"
        className="size-2 shrink-0 rounded-full"
        style={{ backgroundColor: color }}
      />
    ) : null}
    <span className="text-foreground truncate font-medium">{children}</span>
  </span>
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
  // oxlint-disable-next-line no-unused-vars
  itemParams,
  label,
  labelRight,
  // oxlint-disable-next-line no-unused-vars
  multiLang,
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

  const nameOf = (id: number): string => {
    const role = known[id];

    return role ? roleOptionName(role, locale) : String(id);
  };
  const colorOf = (id: number): string | undefined =>
    known[id]?.color ?? undefined;

  const remove = (id: number) => {
    field.onChange(multiple ? ids.filter(item => item !== id) : null);
  };

  const label_ = !!label && (
    <AutoFormLabel
      isOptional={otherProps.isOptional}
      labelRight={labelRight}
      tip={tip}
    >
      {label}
    </AutoFormLabel>
  );

  const picker = (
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
      renderOption={option => (
        <RoleLabel color={option.color}>
          {roleOptionName(option, locale)}
        </RoleLabel>
      )}
      search={async value =>
        (await search(value)).filter(role => !excludeIds.includes(role.id))
      }
      searchPlaceholder={searchPlaceholder}
      selectedIds={ids}
      trigger={
        !multiple && ids.length > 0 ? (
          <RoleLabel color={colorOf(ids[0])}>{nameOf(ids[0])}</RoleLabel>
        ) : (
          <span className="text-muted-foreground truncate">
            {placeholder ?? t("select_option")}
          </span>
        )
      }
    />
  );

  if (!multiple) {
    return (
      <>
        {label_}
        {picker}
        {!!description && <AutoFormDesc>{description}</AutoFormDesc>}
        <FormMessage />
      </>
    );
  }

  return (
    <>
      {label_}

      {ids.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {ids.map(id => (
            <li key={id}>
              <Badge className="gap-1 overflow-visible pe-1" variant="outline">
                <RoleLabel color={colorOf(id)}>{nameOf(id)}</RoleLabel>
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
                  <XIcon aria-hidden weight="duotone" />
                </Button>
              </Badge>
            </li>
          ))}
        </ul>
      )}

      {picker}
      {!!description && <AutoFormDesc>{description}</AutoFormDesc>}
      <FormMessage />
    </>
  );
};
