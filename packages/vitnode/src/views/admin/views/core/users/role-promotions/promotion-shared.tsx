import type {
  PromotionCondition,
  PromotionConditionGroup,
  PromotionConditions,
  PromotionMatch,
} from "@vitnode/api/lib/shared/role-automation";

import { contentNouns } from "@vitnode/api/content/admin/labels";
import {
  flattenConditions,
  isPromotionConditionGroup,
} from "@vitnode/api/lib/shared/role-automation";
import { cn } from "cn";
import React from "react";
import { useFormatter, useLocale, useTranslations } from "use-intl";

import type {
  RoleOption,
  RoleSearch,
} from "@/components/form/fields/input-roles";

import { AsyncPicker } from "@/components/form/common/async-picker";
import { roleOptionName } from "@/components/form/fields/input-roles";
import { RoleFormat } from "@/components/role-format";
import { adminErrorCodeOf } from "@/views/admin/views/core/shared/admin-mutation";

import type {
  AdminPromotionCriteria,
  AdminPromotionRuleDraft,
} from "./role-promotions-api";

/** Roles seen so far, so ids picked earlier keep showing a name. */
export type KnownRoles = Map<number, RoleOption>;

/** The roles a screen knows by id, and `register` for those a search finds. */
export const useKnownRoles = (initial: RoleOption[]) => {
  const [found, setFound] = React.useState<RoleOption[]>([]);
  const known = React.useMemo<KnownRoles>(
    () => new Map([...initial, ...found].map(role => [role.id, role])),
    [found, initial],
  );
  const register = React.useCallback((roles: RoleOption[]) => {
    setFound(previous => [...previous, ...roles]);
  }, []);

  return { known, register };
};

const useRoleNameOf = (known: KnownRoles) => {
  const locale = useLocale();

  return (id: number): string => {
    const role = known.get(id);

    return role ? roleOptionName(role, locale) : `#${id}`;
  };
};

const RoleName = ({ id, known }: { id: number; known: KnownRoles }) => {
  const role = known.get(id);

  return role ? (
    <RoleFormat
      className={cn(
        "max-w-full ps-px align-bottom",
        !role.color && "text-foreground",
      )}
      role={role}
    />
  ) : (
    <span className="font-medium">#{id}</span>
  );
};

/** One role, or several; the button shows what is picked. */
export const RolesPicker = ({
  className,
  known,
  multiple = false,
  onChange,
  placeholder,
  register,
  searchRoles,
  value,
}: {
  className?: string;
  known: KnownRoles;
  multiple?: boolean;
  onChange: (ids: number[]) => void;
  placeholder: string;
  register: (roles: RoleOption[]) => void;
  searchRoles: RoleSearch;
  value: number[];
}) => (
  <AsyncPicker<RoleOption>
    className={cn("h-auto min-h-9 text-start whitespace-normal", className)}
    closeOnSelect={!multiple}
    onSelect={option => {
      register([option]);
      if (!multiple) onChange([option.id]);
      else if (value.includes(option.id)) {
        onChange(value.filter(id => id !== option.id));
      } else onChange([...value, option.id]);
    }}
    renderOption={option => <RoleFormat role={option} />}
    search={searchRoles}
    selectedIds={value}
    trigger={
      value.length === 0 ? (
        <span className="text-muted-foreground truncate">{placeholder}</span>
      ) : (
        <span className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
          {value.map(id => (
            <RoleName id={id} key={id} known={known} />
          ))}
        </span>
      )
    }
  />
);

/**
 * The plural name of a content type a condition counts, with its plugin when
 * two plugins use the same name: "Topics", "Comments (blog)".
 */
export const useContentTypeNames = (criteria: AdminPromotionCriteria) => {
  const t = useTranslations();

  return React.useMemo(() => {
    const entries = criteria.contentTypes.map(type => {
      const translate = (
        key: string,
        values?: Record<string, number | string>,
      ) => t(key as "core.global.save", values);
      const nouns = contentNouns(
        { id: type.typeId },
        type.pluginId,
        Object.assign(translate, {
          has: (key: string) => t.has(key as "core.global.save"),
        }),
      );

      return { ...type, label: nouns.plural };
    });

    return new Map(
      entries.map(type => [
        type.key,
        entries.filter(({ label }) => label === type.label).length > 1
          ? `${type.label} (${type.pluginId.split("/").at(-1)})`
          : type.label,
      ]),
    );
  }, [criteria, t]);
};

/** One condition in plain words: "at least 60 reputation". */
export const useConditionText = ({
  criteria,
  known,
}: {
  criteria: AdminPromotionCriteria;
  known: KnownRoles;
}) => {
  const t = useTranslations("admin.role_automation.promotions");
  const format = useFormatter();
  const nameOf = useRoleNameOf(known);
  const contentTypes = useContentTypeNames(criteria);

  return (condition: PromotionCondition): string => {
    const { contentType, op, type, value } = condition;
    const variant = typeof value === "boolean" ? (value ? "yes" : "no") : op;
    const key = `conditions.${type}.${variant}`;
    // A condition type this version has no sentence for.
    if (!t.has(key as "conditions.reputation.gte")) return type;

    return t(key as "conditions.content_count.gte", {
      content: contentTypes.get(contentType ?? "") ?? contentType ?? "",
      roles: Array.isArray(value)
        ? format.list(value.map(nameOf), { type: "disjunction" })
        : "",
      value: typeof value === "number" ? value : 0,
    });
  };
};

type PromotionSentenceRule = Pick<
  AdminPromotionRuleDraft,
  "action" | "durationDays" | "excludeRoleIds" | "fromRoleIds" | "roleId"
>;

/** The rule's "who" and "what" as plain text, for labels and its stored name. */
export const useRuleText = (known: KnownRoles) => {
  const t = useTranslations("admin.role_automation.promotions.sentence");
  const format = useFormatter();
  const nameOf = useRoleNameOf(known);

  return ({ action, fromRoleIds, roleId }: PromotionSentenceRule): string =>
    t.markup(action, {
      role: () => (roleId === null ? "" : nameOf(roleId)),
      who: () =>
        fromRoleIds.length === 0
          ? t("everyone")
          : format.list(fromRoleIds.map(nameOf), { type: "disjunction" }),
    });
};

const RoleList = ({ ids, known }: { ids: number[]; known: KnownRoles }) => {
  const t = useTranslations("admin.role_automation.promotions.sentence");

  return ids.map((id, index) => (
    <React.Fragment key={id}>
      {index > 0 ? ` ${t("or")} ` : null}
      <RoleName id={id} known={known} />
    </React.Fragment>
  ));
};

/** "Newcomer also gets Regular for 30 days, except Restricted". */
export const RuleSentence = ({
  className,
  known,
  rule: { action, durationDays, excludeRoleIds, fromRoleIds, roleId },
}: {
  className?: string;
  known: KnownRoles;
  rule: PromotionSentenceRule;
}) => {
  const t = useTranslations("admin.role_automation.promotions.sentence");

  return (
    <span className={cn("text-muted-foreground leading-relaxed", className)}>
      {t.rich(action, {
        role: () =>
          roleId === null ? (
            <span aria-hidden="true">…</span>
          ) : (
            <RoleName id={roleId} known={known} />
          ),
        who: () =>
          fromRoleIds.length === 0 ? (
            <span className="text-foreground font-medium">{t("everyone")}</span>
          ) : (
            <RoleList ids={fromRoleIds} known={known} />
          ),
      })}
      {durationDays === null || action === "remove_secondary"
        ? null
        : ` ${t("duration", { days: durationDays })}`}
      {excludeRoleIds.length > 0 ? (
        <>
          {`, ${t("except")} `}
          <RoleList ids={excludeRoleIds} known={known} />
        </>
      ) : null}
    </span>
  );
};

interface SentencePart {
  id: string;
  node: React.ReactNode;
}

const Joined = ({
  match,
  parts,
}: {
  match: PromotionMatch;
  parts: SentencePart[];
}) => {
  const t = useTranslations("admin.role_automation.promotions.sentence");

  return parts.map(({ id, node }, index) => (
    <React.Fragment key={id}>
      {index > 0 ? (
        <span className="text-muted-foreground">
          {` ${match === "all" ? t("and") : t("or")} `}
        </span>
      ) : null}
      {node}
    </React.Fragment>
  ));
};

const sizeOf = (item: PromotionCondition | PromotionConditionGroup) =>
  isPromotionConditionGroup(item) ? item.items.length : 1;

/** "When at least 60 reputation and no warnings and 2 more". */
export const ConditionsSentence = ({
  className,
  conditions,
  criteria,
  known,
  limit,
}: {
  className?: string;
  conditions: PromotionConditions;
  criteria: AdminPromotionCriteria;
  known: KnownRoles;
  /** How many conditions to spell out; the rest become "2 more". */
  limit: number;
}) => {
  const t = useTranslations("admin.role_automation.promotions.sentence");
  const textOf = useConditionText({ criteria, known });
  const shown: PromotionConditions["items"] = [];
  let size = 0;
  for (const item of conditions.items) {
    if (size > 0 && size + sizeOf(item) > limit) break;
    shown.push(item);
    size += sizeOf(item);
  }
  const hidden = flattenConditions(conditions).length - size;

  const partsOf = (items: PromotionConditions["items"]): SentencePart[] =>
    items.map((item, index) => {
      const id = String(index);
      if (!isPromotionConditionGroup(item)) return { id, node: textOf(item) };
      const group = <Joined match={item.match} parts={partsOf(item.items)} />;

      return {
        id,
        node: item.items.length > 1 ? <>({group})</> : group,
      };
    });

  return (
    <span className={cn("leading-relaxed text-pretty", className)}>
      <span className="text-muted-foreground">{t("when")} </span>
      <Joined
        match={conditions.match}
        parts={[
          ...partsOf(shown),
          ...(hidden > 0
            ? [
                {
                  id: "more",
                  node: (
                    <span className="text-muted-foreground">
                      {t("more", { count: hidden })}
                    </span>
                  ),
                },
              ]
            : []),
        ]}
      />
    </span>
  );
};

const SAVE_ERRORS = [
  "invalid_condition",
  "invalid_role",
  "staff_role",
  "too_many_conditions",
  "invalid_duration",
] as const;

/** Why the API refused a rule, in words. */
export const usePromotionSaveError = () => {
  const t = useTranslations("admin.role_automation.promotions.editor.errors");

  return (message: string | undefined): string => {
    const code = adminErrorCodeOf(message);

    return t(SAVE_ERRORS.find(item => item === code) ?? "generic");
  };
};
