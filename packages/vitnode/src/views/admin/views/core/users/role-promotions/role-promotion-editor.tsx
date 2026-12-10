import type {
  PromotionCondition,
  PromotionConditionGroup,
  PromotionConditions,
  PromotionMatch,
  PromotionOperator,
  PromotionRuleAction,
  PromotionRuleMode,
} from "@vitnode/api/lib/shared/role-automation";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  isPromotionConditionGroup,
  PROMOTION_MAX_CONDITIONS,
  ROLE_GRANT_MAX_DAYS,
} from "@vitnode/api/lib/shared/role-automation";
import {
  CheckIcon,
  ListPlusIcon,
  PlusIcon,
  SaveIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import React from "react";
import { toast } from "sonner";
import { useDebounce } from "use-debounce";
import { useTranslations } from "use-intl";

import type { RoleSearch } from "@/components/form/fields/input-roles";
import type { UserOption } from "@/components/form/fields/input-users";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";
import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { AsyncPicker } from "@/components/form/common/async-picker";
import { UserOptionRow } from "@/components/form/fields/input-users";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogFooter, useDialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  ADMIN_ROLE_PROMOTIONS_SCREEN,
  adminScopedQueryKey,
} from "@/views/admin/views/core/shared/admin-scope";

import type { KnownRoles } from "./promotion-shared";
import type {
  AdminPromotionCriteria,
  AdminPromotionCriterion,
  AdminPromotionRule,
  AdminPromotionRuleInput,
} from "./role-promotions-api";

import {
  ConditionSummary,
  flattenConditions,
  RoleIdsPicker,
  useKnownRoles,
} from "./promotion-shared";
import {
  explainAdminPromotionRule,
  previewAdminPromotionRule,
  promotionErrorCodeOf,
} from "./role-promotions-api";

const SAVE_ERRORS = [
  "invalid_condition",
  "invalid_role",
  "staff_role",
  "too_many_conditions",
  "invalid_duration",
] as const;

/**
 * Stable React keys for condition rows, which have no ids: an edit replaces a
 * row's object, so the new object inherits the old one's key, and removing a
 * row never shifts the keys (and focus) of the rows after it.
 */
const rowKeys = new WeakMap<object, string>();
let lastRowKey = 0;

const rowKey = (row: object): string => {
  let key = rowKeys.get(row);
  if (!key) {
    lastRowKey += 1;
    key = `row-${lastRowKey}`;
    rowKeys.set(row, key);
  }

  return key;
};

const keepRowKey = <T extends object>(from: object, to: T): T => {
  rowKeys.set(to, rowKey(from));

  return to;
};

interface Draft extends Omit<AdminPromotionRuleInput, "roleId"> {
  roleId: null | number;
}

const defaultValueFor = (
  criterion: AdminPromotionCriterion,
): PromotionCondition["value"] => {
  switch (criterion.input) {
    case "boolean":
      return true;
    case "days":
      return 30;
    case "roles":
      return [];
    default:
      return 10;
  }
};

const newCondition = (
  criteria: AdminPromotionCriteria,
  type = criteria.criteria[0]?.id ?? "reputation",
): PromotionCondition => {
  const criterion = criteria.criteria.find(item => item.id === type);
  if (!criterion) return { op: "gte", type, value: 0 };

  return {
    ...(criterion.input === "content_count"
      ? { contentType: criteria.contentTypes[0]?.key }
      : {}),
    op: criterion.operators[0] ?? "gte",
    type: criterion.id,
    value: defaultValueFor(criterion),
  };
};

const conditionCount = (conditions: PromotionConditions) =>
  flattenConditions(conditions).length;

const draftFrom = (
  rule: AdminPromotionRule | undefined,
  criteria: AdminPromotionCriteria,
): Draft =>
  rule
    ? {
        action: rule.action,
        conditions: rule.conditions,
        durationDays: rule.durationDays,
        enabled: rule.enabled,
        excludeRoleIds: rule.excludeRoleIds,
        fromRoleIds: rule.fromRoleIds,
        mode: rule.mode,
        name: rule.name,
        roleId: rule.roleId,
        stopProcessing: rule.stopProcessing,
      }
    : {
        action: "set_primary",
        conditions: {
          items: [newCondition(criteria, "reputation")],
          match: "all",
        },
        durationDays: null,
        enabled: true,
        excludeRoleIds: [],
        fromRoleIds: [],
        mode: "once",
        name: "",
        roleId: null,
        stopProcessing: false,
      };

const asInput = (draft: Draft): AdminPromotionRuleInput | null =>
  draft.roleId === null || draft.conditions.items.length === 0
    ? null
    : {
        ...draft,
        durationDays:
          draft.action === "remove_secondary" ? null : draft.durationDays,
        name: draft.name.trim() === "" ? "-" : draft.name.trim(),
        roleId: draft.roleId,
      };

const Section = ({
  children,
  description,
  title,
}: {
  children: React.ReactNode;
  description?: string;
  title: string;
}) => {
  const id = React.useId();

  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold text-balance" id={id}>
          {title}
        </h3>
        {description ? (
          <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
            {description}
          </p>
        ) : null}
      </div>
      {children}
    </section>
  );
};

const MatchSelect = ({
  label,
  onChange,
  value,
}: {
  label: string;
  onChange: (match: PromotionMatch) => void;
  value: PromotionMatch;
}) => {
  const t = useTranslations("admin.role_automation.promotions.editor");
  const items = [
    { label: t("match_options.all"), value: "all" as const },
    { label: t("match_options.any"), value: "any" as const },
  ];

  return (
    <Select
      items={items}
      onValueChange={next => {
        if (next === "all" || next === "any") onChange(next);
      }}
      value={value}
    >
      <SelectTrigger aria-label={label} className="w-auto" size="sm">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map(item => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

const ConditionRow = ({
  condition,
  criteria,
  known,
  onChange,
  onRemove,
  register,
  searchRoles,
}: {
  condition: PromotionCondition;
  criteria: AdminPromotionCriteria;
  known: KnownRoles;
  onChange: (condition: PromotionCondition) => void;
  onRemove: () => void;
  register: Parameters<typeof RoleIdsPicker>[0]["register"];
  searchRoles: RoleSearch;
}) => {
  const t = useTranslations("admin.role_automation.promotions");
  const criterion = criteria.criteria.find(item => item.id === condition.type);
  const groups = [...new Set(criteria.criteria.map(item => item.group))];
  const typeItems = criteria.criteria.map(item => ({
    label: t(`criteria.${item.id}` as "criteria.reputation"),
    value: item.id,
  }));
  const operatorItems = (criterion?.operators ?? []).map(op => ({
    label: t(`operators.${op}`),
    value: op,
  }));
  const contentItems = criteria.contentTypes.map(item => ({
    label: `${item.name} (${item.pluginId})`,
    value: item.key,
  }));
  const booleanItems = [
    { label: t("summary.yes"), value: "true" },
    { label: t("summary.no"), value: "false" },
  ];

  const numberInput = (
    <Input
      aria-label={t("editor.value")}
      className="w-28"
      inputMode="numeric"
      max={1_000_000_000}
      min={0}
      onChange={event => {
        const next = Number.parseInt(event.target.value, 10);
        onChange({
          ...condition,
          value: Number.isNaN(next) ? 0 : Math.max(0, next),
        });
      }}
      type="number"
      value={typeof condition.value === "number" ? condition.value : 0}
    />
  );

  let valueInput: React.ReactNode = numberInput;
  if (criterion?.input === "days") {
    valueInput = (
      <span className="flex items-center gap-2">
        {numberInput}
        <span className="text-muted-foreground text-sm">
          {t("editor.days_unit")}
        </span>
      </span>
    );
  } else if (criterion?.input === "boolean") {
    valueInput = (
      <Select
        items={booleanItems}
        onValueChange={next => {
          onChange({ ...condition, value: next === "true" });
        }}
        value={condition.value === true ? "true" : "false"}
      >
        <SelectTrigger aria-label={t("editor.value")} className="w-28">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {booleanItems.map(item => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  } else if (criterion?.input === "roles") {
    valueInput = (
      <div className="min-w-48 flex-1">
        <RoleIdsPicker
          known={known}
          multiple
          onChange={ids => {
            onChange({ ...condition, value: ids });
          }}
          placeholder={t("editor.pick_roles")}
          register={register}
          searchRoles={searchRoles}
          value={Array.isArray(condition.value) ? condition.value : []}
        />
      </div>
    );
  } else if (criterion?.input === "content_count") {
    valueInput = (
      <span className="flex flex-wrap items-center gap-2">
        <Select
          items={contentItems}
          onValueChange={next => {
            if (typeof next === "string") {
              onChange({ ...condition, contentType: next });
            }
          }}
          value={condition.contentType ?? null}
        >
          <SelectTrigger aria-label={t("editor.content_type")} className="w-56">
            <SelectValue placeholder={t("editor.content_type")} />
          </SelectTrigger>
          <SelectContent>
            {contentItems.map(item => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {numberInput}
      </span>
    );
  }

  return (
    <li className="bg-muted/40 flex flex-wrap items-center gap-2 rounded-lg border p-2">
      <Select
        items={typeItems}
        onValueChange={next => {
          if (typeof next === "string" && next !== condition.type) {
            onChange(newCondition(criteria, next));
          }
        }}
        value={condition.type}
      >
        <SelectTrigger aria-label={t("editor.condition_type")} className="w-48">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {groups.map(group => (
            <SelectGroup key={group}>
              <SelectLabel>{t(`groups.${group}`)}</SelectLabel>
              {criteria.criteria
                .filter(item => item.group === group)
                .map(item => (
                  <SelectItem key={item.id} value={item.id}>
                    {t(`criteria.${item.id}` as "criteria.reputation")}
                  </SelectItem>
                ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
      {operatorItems.length > 1 ? (
        <Select
          items={operatorItems}
          onValueChange={next => {
            if (next) onChange({ ...condition, op: next as PromotionOperator });
          }}
          value={condition.op}
        >
          <SelectTrigger aria-label={t("editor.operator")} className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {operatorItems.map(item => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <span className="text-muted-foreground text-sm">
          {t(`operators.${condition.op}`)}
        </span>
      )}
      {valueInput}
      <Button
        aria-label={t("editor.remove_condition")}
        className="ms-auto"
        onClick={onRemove}
        size="icon-sm"
        type="button"
        variant="ghost"
      >
        <XIcon aria-hidden="true" />
      </Button>
    </li>
  );
};

const ConditionsBuilder = ({
  criteria,
  known,
  onChange,
  register,
  searchRoles,
  value,
}: {
  criteria: AdminPromotionCriteria;
  known: KnownRoles;
  onChange: (conditions: PromotionConditions) => void;
  register: Parameters<typeof RoleIdsPicker>[0]["register"];
  searchRoles: RoleSearch;
  value: PromotionConditions;
}) => {
  const t = useTranslations("admin.role_automation.promotions.editor");
  const atLimit = conditionCount(value) >= PROMOTION_MAX_CONDITIONS;

  const setItem = (
    index: number,
    item: null | PromotionCondition | PromotionConditionGroup,
  ) => {
    const items = [...value.items];
    const previous = items[index];
    if (item === null) items.splice(index, 1);
    else items[index] = previous ? keepRowKey(previous, item) : item;
    onChange({ ...value, items });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>{t("match_prefix")}</span>
        <MatchSelect
          label={t("match_prefix")}
          onChange={match => {
            onChange({ ...value, match });
          }}
          value={value.match}
        />
      </div>

      {value.items.length === 0 ? (
        <p className="text-muted-foreground text-sm" role="alert">
          {t("no_conditions")}
        </p>
      ) : null}

      <ul className="flex flex-col gap-2">
        {value.items.map((item, index) =>
          isPromotionConditionGroup(item) ? (
            <li
              className="flex flex-col gap-2 rounded-lg border border-dashed p-3"
              key={rowKey(item)}
            >
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium">{t("group_title")}</span>
                <MatchSelect
                  label={t("group_title")}
                  onChange={match => {
                    setItem(index, { ...item, match });
                  }}
                  value={item.match}
                />
                <Button
                  aria-label={t("remove_group")}
                  className="ms-auto"
                  onClick={() => {
                    setItem(index, null);
                  }}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <Trash2Icon aria-hidden="true" />
                </Button>
              </div>
              <ul className="flex flex-col gap-2">
                {item.items.map((condition, inner) => (
                  <ConditionRow
                    condition={condition}
                    criteria={criteria}
                    key={rowKey(condition)}
                    known={known}
                    onChange={next => {
                      const items = [...item.items];
                      items[inner] = keepRowKey(condition, next);
                      setItem(index, { ...item, items });
                    }}
                    onRemove={() => {
                      const items = item.items.filter((_, i) => i !== inner);
                      setItem(index, items.length ? { ...item, items } : null);
                    }}
                    register={register}
                    searchRoles={searchRoles}
                  />
                ))}
              </ul>
              <Button
                className="w-fit"
                disabled={atLimit}
                onClick={() => {
                  setItem(index, {
                    ...item,
                    items: [...item.items, newCondition(criteria)],
                  });
                }}
                size="sm"
                type="button"
                variant="ghost"
              >
                <PlusIcon aria-hidden="true" />
                {t("add_condition")}
              </Button>
            </li>
          ) : (
            <ConditionRow
              condition={item}
              criteria={criteria}
              key={rowKey(item)}
              known={known}
              onChange={next => {
                setItem(index, next);
              }}
              onRemove={() => {
                setItem(index, null);
              }}
              register={register}
              searchRoles={searchRoles}
            />
          ),
        )}
      </ul>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          disabled={atLimit}
          onClick={() => {
            onChange({
              ...value,
              items: [...value.items, newCondition(criteria)],
            });
          }}
          size="sm"
          type="button"
          variant="outline"
        >
          <PlusIcon aria-hidden="true" />
          {t("add_condition")}
        </Button>
        <Button
          disabled={atLimit}
          onClick={() => {
            onChange({
              ...value,
              items: [
                ...value.items,
                {
                  items: [newCondition(criteria), newCondition(criteria)],
                  match: "any",
                },
              ],
            });
          }}
          size="sm"
          type="button"
          variant="outline"
        >
          <ListPlusIcon aria-hidden="true" />
          {t("add_group")}
        </Button>
        <span className="text-muted-foreground text-sm">
          {t("max_conditions", { max: PROMOTION_MAX_CONDITIONS })}
        </span>
      </div>
    </div>
  );
};

const PreviewPanel = ({
  adminUserId,
  id,
  rule,
}: {
  adminUserId: AdminIdentity;
  id?: number;
  rule: AdminPromotionRuleInput | null;
}) => {
  const t = useTranslations("admin.role_automation.promotions.preview");
  const [debounced] = useDebounce(rule, 600);
  const query = useQuery({
    enabled: debounced !== null,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      if (!debounced) throw new Error("No rule to preview.");

      return await previewAdminPromotionRule({ id, rule: debounced });
    },
    queryKey: adminScopedQueryKey(
      ADMIN_ROLE_PROMOTIONS_SCREEN,
      adminUserId,
      "preview",
      id ?? null,
      debounced,
    ),
    retry: false,
  });

  if (rule === null) {
    return (
      <p className="text-muted-foreground text-sm leading-relaxed">
        {t("incomplete")}
      </p>
    );
  }
  if (query.isError && !query.data) {
    return (
      <p className="text-destructive text-sm" role="alert">
        {t("error")}
      </p>
    );
  }
  if (query.isPending) {
    return (
      <div aria-hidden="true" className="flex flex-col gap-2">
        <Skeleton className="h-5 w-56" />
        <Skeleton className="h-6 w-full" />
        <Skeleton className="h-6 w-3/4" />
      </div>
    );
  }

  return (
    <div aria-busy={query.isFetching} className="flex flex-col gap-3">
      {query.isError ? (
        <p className="text-destructive text-sm" role="alert">
          {t("error")}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Badge variant="secondary">
          {t("matching", { count: query.data.matching })}
        </Badge>
        <Badge variant={query.data.changing > 0 ? "success" : "outline"}>
          {t("changing", { count: query.data.changing })}
        </Badge>
      </div>
      {query.data.sample.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {query.data.sample.map(user => (
            <li key={user.id}>
              <UserOptionRow user={user} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const CheckMemberPanel = ({
  adminUserId,
  criteria,
  id,
  known,
  rule,
  searchUsers,
}: {
  adminUserId: AdminIdentity;
  criteria: AdminPromotionCriteria;
  id?: number;
  known: KnownRoles;
  rule: AdminPromotionRuleInput | null;
  searchUsers: (search: string) => Promise<UserOption[]>;
}) => {
  const t = useTranslations("admin.role_automation.promotions.check");
  const [user, setUser] = React.useState<null | UserOption>(null);
  const [debounced] = useDebounce(rule, 600);
  const query = useQuery({
    enabled: debounced !== null && user !== null,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      if (!debounced || !user) throw new Error("Nothing to check.");

      return await explainAdminPromotionRule({
        id,
        rule: debounced,
        userId: user.id,
      });
    },
    queryKey: adminScopedQueryKey(
      ADMIN_ROLE_PROMOTIONS_SCREEN,
      adminUserId,
      "explain",
      id ?? null,
      user?.id ?? null,
      debounced,
    ),
    retry: false,
  });
  const conditions = rule ? flattenConditions(rule.conditions) : [];

  const flags = query.data
    ? [
        query.data.staff && t("staff"),
        query.data.suspended && t("suspended"),
        !query.data.inScope && t("out_of_scope"),
        query.data.alreadyApplied && t("already_applied"),
        !query.data.actionNeeded && t("not_needed"),
      ].filter((item): item is string => typeof item === "string")
    : [];

  return (
    <div className="flex flex-col gap-3">
      <AsyncPicker<UserOption>
        onSelect={setUser}
        renderOption={option => <UserOptionRow user={option} />}
        search={searchUsers}
        selectedIds={user ? [user.id] : []}
        trigger={
          user ? (
            <UserOptionRow user={user} />
          ) : (
            <span className="text-muted-foreground truncate">{t("pick")}</span>
          )
        }
      />
      {user === null ? null : query.isError && !query.data ? (
        <p className="text-destructive text-sm" role="alert">
          {t("error")}
        </p>
      ) : query.isPending ? (
        <div aria-hidden="true" className="flex flex-col gap-2">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-5 w-full" />
        </div>
      ) : (
        <div aria-busy={query.isFetching} className="flex flex-col gap-3">
          <Badge variant={query.data.wouldApply ? "success" : "secondary"}>
            {query.data.wouldApply ? t("would_apply") : t("would_not_apply")}
          </Badge>
          {flags.length > 0 ? (
            <ul className="text-muted-foreground flex list-disc flex-col gap-1 ps-5 text-sm">
              {flags.map(flag => (
                <li key={flag}>{flag}</li>
              ))}
            </ul>
          ) : null}
          <ul className="flex flex-col gap-2">
            {query.data.conditions.map((result, index) => {
              const entry = conditions[index];
              if (!entry) return null;

              return (
                <li
                  className="flex flex-wrap items-center gap-2 text-sm"
                  key={result.path.join("-")}
                >
                  {result.passed ? (
                    <CheckIcon
                      aria-label={t("passed")}
                      className="text-success size-4 shrink-0"
                    />
                  ) : (
                    <XIcon
                      aria-label={t("failed")}
                      className="text-destructive size-4 shrink-0"
                    />
                  )}
                  <ConditionSummary
                    condition={entry.condition}
                    criteria={criteria}
                    known={known}
                  />
                  {result.value === null ? null : (
                    <span className="text-muted-foreground">
                      {t("value", {
                        value:
                          typeof result.value === "boolean"
                            ? result.value
                              ? t("yes")
                              : t("no")
                            : String(result.value),
                      })}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
};

export interface RolePromotionEditorProps {
  adminUserId: AdminIdentity;
  criteria: AdminPromotionCriteria;
  onSave: (args: {
    id?: number;
    values: AdminPromotionRuleInput;
  }) => Promise<AdminMutationResult<{ id: number }>>;
  onSaved: () => void;
  rule?: AdminPromotionRule;
  searchRoles: RoleSearch;
  searchUsers: (search: string) => Promise<UserOption[]>;
}

/** The rule editor, inside a Dialog: who, conditions, action, preview, member check. */
export const RolePromotionEditor = ({
  adminUserId,
  criteria,
  onSave,
  onSaved,
  rule,
  searchRoles,
  searchUsers,
}: RolePromotionEditorProps) => {
  const t = useTranslations("admin.role_automation.promotions");
  const tGlobal = useTranslations("core.global");
  const { setIsDirty } = useDialog();
  const { known, register } = useKnownRoles(
    searchRoles,
    rule ? [rule.role] : [],
  );
  const [draft, setDraft] = React.useState<Draft>(() =>
    draftFrom(rule, criteria),
  );
  const [isPending, startTransition] = React.useTransition();
  const [showErrors, setShowErrors] = React.useState(false);
  const ids = React.useId();

  const update = (patch: Partial<Draft>) => {
    setDraft(previous => ({ ...previous, ...patch }));
    setIsDirty?.(true);
  };

  const input = asInput(draft);
  const nameMissing = draft.name.trim() === "";

  const actionItems = (
    ["set_primary", "add_secondary", "remove_secondary"] as const
  ).map(value => ({ label: t(`actions.${value}`), value }));

  const onSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!input || nameMissing) {
      setShowErrors(true);

      return;
    }
    startTransition(async () => {
      const result = await onSave({ id: rule?.id, values: input });
      if ("error" in result) {
        const code = promotionErrorCodeOf(result.error.message);
        toast.error(t("editor.error"), {
          description: t(
            `editor.errors.${SAVE_ERRORS.find(item => item === code) ?? "generic"}`,
          ),
        });

        return;
      }
      setIsDirty?.(false);
      toast.success(rule ? t("editor.saved_edit") : t("editor.saved_create"), {
        description: t("editor.saved_desc"),
      });
      onSaved();
    });
  };

  return (
    <form className="flex flex-col gap-8" noValidate onSubmit={onSubmit}>
      <Section title={t("editor.sections.general")}>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${ids}-name`}>{t("editor.name")}</Label>
          <Input
            aria-invalid={showErrors && nameMissing}
            id={`${ids}-name`}
            maxLength={255}
            onChange={event => {
              update({ name: event.target.value });
            }}
            placeholder={t("editor.name_placeholder")}
            value={draft.name}
          />
          {showErrors && nameMissing ? (
            <p className="text-destructive text-sm" role="alert">
              {t("editor.name_required")}
            </p>
          ) : null}
        </div>

        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${ids}-enabled`}>{t("editor.enabled")}</Label>
            <p className="text-muted-foreground text-sm leading-relaxed">
              {t("editor.enabled_desc")}
            </p>
          </div>
          <Switch
            checked={draft.enabled}
            id={`${ids}-enabled`}
            onCheckedChange={checked => {
              update({ enabled: checked });
            }}
          />
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium" id={`${ids}-mode`}>
            {t("editor.mode")}
          </span>
          <RadioGroup
            aria-labelledby={`${ids}-mode`}
            className="flex flex-col gap-3"
            onValueChange={value => {
              update({ mode: value as PromotionRuleMode });
            }}
            value={draft.mode}
          >
            {(["once", "sync"] as const).map(mode => (
              <Label
                className="flex items-start gap-3 rounded-lg border p-3 font-normal"
                key={mode}
              >
                <RadioGroupItem className="mt-0.5" value={mode} />
                <span className="flex flex-col gap-1">
                  <span className="font-medium">{t(`modes.${mode}`)}</span>
                  <span className="text-muted-foreground text-sm leading-relaxed">
                    {t(`mode_help.${mode}`)}
                  </span>
                </span>
              </Label>
            ))}
          </RadioGroup>
        </div>

        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${ids}-stop`}>{t("editor.stop_processing")}</Label>
            <p className="text-muted-foreground text-sm leading-relaxed">
              {t("editor.stop_processing_desc")}
            </p>
          </div>
          <Switch
            checked={draft.stopProcessing}
            id={`${ids}-stop`}
            onCheckedChange={checked => {
              update({ stopProcessing: checked });
            }}
          />
        </div>
      </Section>

      <Section
        description={t("editor.who_desc")}
        title={t("editor.sections.who")}
      >
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">{t("editor.from_roles")}</span>
          <RoleIdsPicker
            known={known}
            multiple
            onChange={fromRoleIds => {
              update({ fromRoleIds });
            }}
            placeholder={
              draft.fromRoleIds.length === 0
                ? t("editor.everyone")
                : t("editor.pick_roles")
            }
            register={register}
            searchRoles={searchRoles}
            value={draft.fromRoleIds}
          />
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">
            {t("editor.exclude_roles")}
          </span>
          <RoleIdsPicker
            known={known}
            multiple
            onChange={excludeRoleIds => {
              update({ excludeRoleIds });
            }}
            placeholder={t("editor.pick_roles")}
            register={register}
            searchRoles={searchRoles}
            value={draft.excludeRoleIds}
          />
        </div>
      </Section>

      <Section title={t("editor.sections.conditions")}>
        <ConditionsBuilder
          criteria={criteria}
          known={known}
          onChange={conditions => {
            update({ conditions });
          }}
          register={register}
          searchRoles={searchRoles}
          value={draft.conditions}
        />
      </Section>

      <Section title={t("editor.sections.action")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">{t("editor.action")}</span>
            <Select
              items={actionItems}
              onValueChange={value => {
                if (value) update({ action: value as PromotionRuleAction });
              }}
              value={draft.action}
            >
              <SelectTrigger aria-label={t("editor.action")} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {actionItems.map(item => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">
              {t("editor.target_role")}
            </span>
            <RoleIdsPicker
              invalid={showErrors && draft.roleId === null}
              known={known}
              multiple={false}
              onChange={roleIds => {
                update({ roleId: roleIds[0] ?? null });
              }}
              placeholder={t("editor.target_role_placeholder")}
              register={register}
              searchRoles={searchRoles}
              value={draft.roleId === null ? [] : [draft.roleId]}
            />
            {showErrors && draft.roleId === null ? (
              <p className="text-destructive text-sm" role="alert">
                {t("editor.role_required")}
              </p>
            ) : null}
          </div>
        </div>

        {draft.action === "remove_secondary" ? (
          <p className="text-muted-foreground text-sm leading-relaxed">
            {t("editor.duration_remove_note")}
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col gap-1">
                <Label htmlFor={`${ids}-duration`}>
                  {t("editor.duration")}
                </Label>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  {t("editor.duration_desc")}
                </p>
              </div>
              <Switch
                checked={draft.durationDays !== null}
                id={`${ids}-duration`}
                onCheckedChange={checked => {
                  update({ durationDays: checked ? 30 : null });
                }}
              />
            </div>
            {draft.durationDays === null ? null : (
              <span className="flex items-center gap-2">
                <Input
                  aria-label={t("editor.duration_days")}
                  className="w-28"
                  inputMode="numeric"
                  max={ROLE_GRANT_MAX_DAYS}
                  min={1}
                  onChange={event => {
                    const next = Number.parseInt(event.target.value, 10);
                    update({
                      durationDays: Number.isNaN(next)
                        ? 1
                        : Math.min(ROLE_GRANT_MAX_DAYS, Math.max(1, next)),
                    });
                  }}
                  type="number"
                  value={draft.durationDays}
                />
                <span className="text-muted-foreground text-sm">
                  {t("editor.days_unit")}
                </span>
              </span>
            )}
          </div>
        )}
      </Section>

      <Section
        description={t("preview.desc")}
        title={t("editor.sections.preview")}
      >
        <PreviewPanel adminUserId={adminUserId} id={rule?.id} rule={input} />
      </Section>

      <Section description={t("check.desc")} title={t("editor.sections.check")}>
        <CheckMemberPanel
          adminUserId={adminUserId}
          criteria={criteria}
          id={rule?.id}
          known={known}
          rule={input}
          searchUsers={searchUsers}
        />
      </Section>

      {showErrors && (!input || nameMissing) ? (
        <Alert variant="destructive">
          <AlertTitle>{t("editor.error")}</AlertTitle>
          <AlertDescription>{t("editor.fix_errors")}</AlertDescription>
        </Alert>
      ) : null}

      <DialogFooter>
        <DialogClose
          render={<Button variant="ghost">{tGlobal("cancel")}</Button>}
        />
        <Button isLoading={isPending} type="submit">
          <SaveIcon aria-hidden="true" />
          {rule ? t("editor.save_edit") : t("editor.save_create")}
        </Button>
      </DialogFooter>
    </form>
  );
};

export default RolePromotionEditor;
