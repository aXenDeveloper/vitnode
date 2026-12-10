import type {
  PromotionCondition,
  PromotionConditions,
} from "@vitnode/api/lib/shared/role-automation";

import { isPromotionConditionGroup } from "@vitnode/api/lib/shared/role-automation";
import { XIcon } from "lucide-react";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import type {
  RoleOption,
  RoleSearch,
} from "@/components/form/fields/input-roles";

import { AsyncPicker } from "@/components/form/common/async-picker";
import { roleOptionName } from "@/components/form/fields/input-roles";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import type { AdminPromotionCriteria } from "./role-promotions-api";

/** Role names seen so far, so ids picked earlier keep showing a name. */
export type KnownRoles = Map<number, RoleOption>;

/**
 * Loads the first page of roles once, so a rule's stored role ids show names
 * before anyone searches.
 */
export const useKnownRoles = (
  searchRoles: RoleSearch,
  initial: RoleOption[] = [],
) => {
  const [known, setKnown] = React.useState<KnownRoles>(
    () => new Map(initial.map(role => [role.id, role])),
  );
  const register = React.useCallback((roles: RoleOption[]) => {
    setKnown(previous => {
      const next = new Map(previous);
      for (const role of roles) next.set(role.id, role);

      return next;
    });
  }, []);
  React.useEffect(() => {
    let cancelled = false;
    void searchRoles("").then(roles => {
      if (!cancelled) register(roles);
    });

    return () => {
      cancelled = true;
    };
  }, [register, searchRoles]);

  return { known, register };
};

const RoleDot = ({ color }: { color?: null | string }) =>
  color ? (
    <span
      aria-hidden="true"
      className="size-2 shrink-0 rounded-full"
      style={{ backgroundColor: color }}
    />
  ) : null;

export const RoleName = ({ id, known }: { id: number; known: KnownRoles }) => {
  const locale = useLocale();
  const role = known.get(id);

  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <RoleDot color={role?.color} />
      <span className="truncate font-medium">
        {role ? roleOptionName(role, locale) : `#${id}`}
      </span>
    </span>
  );
};

/** A role picker outside `AutoForm`: one id, or several shown as removable badges. */
export const RoleIdsPicker = ({
  disabled,
  excludeIds = [],
  id,
  invalid,
  known,
  multiple,
  onChange,
  placeholder,
  register,
  searchRoles,
  value,
}: {
  disabled?: boolean;
  excludeIds?: number[];
  id?: string;
  invalid?: boolean;
  known: KnownRoles;
  multiple: boolean;
  onChange: (ids: number[]) => void;
  placeholder: string;
  register: (roles: RoleOption[]) => void;
  searchRoles: RoleSearch;
  value: number[];
}) => {
  const t = useTranslations("core.global");

  return (
    <div className="flex flex-col gap-2" id={id}>
      {multiple && value.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {value.map(roleId => (
            <li key={roleId}>
              <Badge className="gap-1 overflow-visible pe-1" variant="outline">
                <RoleName id={roleId} known={known} />
                <Button
                  aria-label={t("remove_named", {
                    name: known.get(roleId)?.name[0]?.name ?? String(roleId),
                  })}
                  className="relative size-5 after:absolute after:-inset-1"
                  disabled={disabled}
                  onClick={() => {
                    onChange(value.filter(item => item !== roleId));
                  }}
                  size="icon"
                  type="button"
                  variant="ghost"
                >
                  <XIcon aria-hidden="true" />
                </Button>
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
      <AsyncPicker<RoleOption>
        disabled={disabled}
        invalid={invalid}
        onSelect={option => {
          register([option]);
          if (!multiple) {
            onChange([option.id]);

            return;
          }
          onChange(
            value.includes(option.id)
              ? value.filter(item => item !== option.id)
              : [...value, option.id],
          );
        }}
        renderOption={option => (
          <RoleName id={option.id} known={new Map([[option.id, option]])} />
        )}
        search={async text => {
          const roles = (await searchRoles(text)).filter(
            role => !excludeIds.includes(role.id),
          );
          register(roles);

          return roles;
        }}
        selectedIds={value}
        trigger={
          !multiple && value[0] !== undefined ? (
            <RoleName id={value[0]} known={known} />
          ) : (
            <span className="text-muted-foreground truncate">
              {placeholder}
            </span>
          )
        }
      />
    </div>
  );
};

/** One condition as a sentence: "Reputation at least 100". */
export const ConditionSummary = ({
  condition,
  criteria,
  known,
}: {
  condition: PromotionCondition;
  criteria: AdminPromotionCriteria;
  known: KnownRoles;
}) => {
  const t = useTranslations("admin.role_automation.promotions");
  const locale = useLocale();
  const criterion = criteria.criteria.find(item => item.id === condition.type);
  const label = criterion
    ? t(`criteria.${criterion.id}` as "criteria.reputation")
    : condition.type;
  const contentType =
    criterion?.input === "content_count"
      ? criteria.contentTypes.find(item => item.key === condition.contentType)
      : undefined;

  let value: string;
  if (typeof condition.value === "boolean") {
    value = condition.value ? t("summary.yes") : t("summary.no");
  } else if (Array.isArray(condition.value)) {
    value = condition.value
      .map(id => {
        const role = known.get(id);

        return role ? roleOptionName(role, locale) : `#${id}`;
      })
      .join(", ");
  } else if (criterion?.input === "days") {
    value = t("summary.days", { count: condition.value });
  } else {
    value = String(condition.value);
  }

  return (
    <span>
      {contentType ? `${label} (${contentType.name})` : label}{" "}
      {t(`operators.${condition.op}`)} {value}
    </span>
  );
};

/** Every condition of a tree, with its position (`[item]` or `[group, item]`). */
export const flattenConditions = (conditions: PromotionConditions) =>
  conditions.items.flatMap((item, index) =>
    isPromotionConditionGroup(item)
      ? item.items.map((condition, inner) => ({
          condition,
          path: [index, inner],
        }))
      : [{ condition: item, path: [index] }],
  );
