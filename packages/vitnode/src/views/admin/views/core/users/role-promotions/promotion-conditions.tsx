import type {
  PromotionCondition,
  PromotionConditionGroup,
  PromotionConditions,
} from "@vitnode/api/lib/shared/role-automation";

import {
  flattenConditions,
  isPromotionConditionGroup,
  PROMOTION_MAX_CONDITIONS,
} from "@vitnode/api/lib/shared/role-automation";
import { cn } from "cn";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useTranslations } from "use-intl";

import type { RoleSearch } from "@/components/form/fields/input-roles";
import type { PhosphorIcon } from "@/components/ui/phosphor";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { CalendarDotsIcon } from "@/icons/calendar-dots";
import { CameraIcon } from "@/icons/camera";
import { ClockIcon } from "@/icons/clock";
import { EnvelopeSimpleOpenIcon } from "@/icons/envelope-simple-open";
import { EyeIcon } from "@/icons/eye";
import { FileTextIcon } from "@/icons/file-text";
import { HeartIcon } from "@/icons/heart";
import { KeyIcon } from "@/icons/key";
import { ListPlusIcon } from "@/icons/list-plus";
import { MedalIcon } from "@/icons/medal";
import { PlusIcon } from "@/icons/plus";
import { ProhibitIcon } from "@/icons/prohibit";
import { UsersIcon } from "@/icons/users";
import { WarningIcon } from "@/icons/warning";
import { XIcon } from "@/icons/x";

import type { KnownRoles, useKnownRoles } from "./promotion-shared";
import type { AdminPromotionCriteria } from "./role-promotions-api";

import { RolesPicker, useContentTypeNames } from "./promotion-shared";

export const EASE = [0.22, 1, 0.36, 1] as const;

const ICONS: Record<string, PhosphorIcon> = {
  account_age_days: CalendarDotsIcon,
  content_count: FileTextIcon,
  email_verified: EnvelopeSimpleOpenIcon,
  has_avatar: CameraIcon,
  has_passkey: KeyIcon,
  has_role: UsersIcon,
  last_seen: EyeIcon,
  reactions_given: HeartIcon,
  reputation: MedalIcon,
  suspended: ProhibitIcon,
  warning_points: WarningIcon,
};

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

interface ConditionOption {
  contentType?: string;
  group: AdminPromotionCriteria["criteria"][number]["group"];
  label: string;
  type: string;
}

/** Everything a condition can check, each countable content type on its own. */
const useConditionOptions = (
  criteria: AdminPromotionCriteria,
): ConditionOption[] => {
  const t = useTranslations("admin.role_automation.promotions.criteria");
  const contentTypes = useContentTypeNames(criteria);

  return criteria.criteria.flatMap(({ group, id, input }) =>
    input === "content_count"
      ? criteria.contentTypes.map(({ key }) => ({
          contentType: key,
          group,
          label: contentTypes.get(key) ?? key,
          type: id,
        }))
      : [
          {
            group,
            label: t.has(id as "reputation") ? t(id as "reputation") : id,
            type: id,
          },
        ],
  );
};

const newCondition = (
  criteria: AdminPromotionCriteria,
  { contentType, type }: ConditionOption,
): PromotionCondition => {
  const criterion = criteria.criteria.find(({ id }) => id === type);
  const values = {
    boolean: true,
    content_count: 10,
    days: 30,
    number: type === "warning_points" ? 0 : 10,
    roles: [] as number[],
  };

  return {
    ...(contentType ? { contentType } : {}),
    op: criterion?.operators[0] ?? "gte",
    type,
    value: values[criterion?.input ?? "number"],
  };
};

const ConditionMenu = ({
  children,
  criteria,
  onPick,
}: {
  children: React.ReactElement;
  criteria: AdminPromotionCriteria;
  onPick: (condition: PromotionCondition) => void;
}) => {
  const t = useTranslations("admin.role_automation.promotions");
  const [open, setOpen] = React.useState(false);
  const options = useConditionOptions(criteria);
  const groups = [...new Set(options.map(({ group }) => group))];

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger render={children} />
      <PopoverContent align="start" className="w-64 p-0">
        <Command>
          <CommandInput placeholder={t("editor.search_conditions")} />
          <CommandList className="max-h-72">
            <CommandEmpty>{t("editor.no_results")}</CommandEmpty>
            {groups.map(group => (
              <CommandGroup heading={t(`groups.${group}`)} key={group}>
                {options
                  .filter(option => option.group === group)
                  .map(option => {
                    const Icon = ICONS[option.type] ?? ClockIcon;

                    return (
                      <CommandItem
                        key={option.contentType ?? option.type}
                        onSelect={() => {
                          onPick(newCondition(criteria, option));
                          setOpen(false);
                        }}
                        value={option.label}
                      >
                        <Icon aria-hidden="true" />
                        {option.label}
                      </CommandItem>
                    );
                  })}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
};

/** A word that switches to its opposite on click: "at least", "and". */
const SwitchWord = ({
  children,
  className,
  label,
  onClick,
}: {
  children: string;
  className?: string;
  label: string;
  onClick: () => void;
}) => (
  <Button
    aria-label={label}
    className={cn("h-7 px-2 font-normal", className)}
    onClick={onClick}
    size="sm"
    type="button"
    variant="outline"
  >
    {children}
  </Button>
);

interface ConditionEditorContext {
  criteria: AdminPromotionCriteria;
  known: KnownRoles;
  register: ReturnType<typeof useKnownRoles>["register"];
  searchRoles: RoleSearch;
}

const ConditionRow = ({
  condition,
  criteria,
  known,
  onChange,
  onRemove,
  register,
  searchRoles,
}: ConditionEditorContext & {
  condition: PromotionCondition;
  onChange: (condition: PromotionCondition) => void;
  onRemove: () => void;
}) => {
  const t = useTranslations("admin.role_automation.promotions");
  const { contentType, op, type, value } = condition;
  const criterion = criteria.criteria.find(({ id }) => id === type);
  const label =
    useConditionOptions(criteria).find(
      option => option.type === type && option.contentType === contentType,
    )?.label ?? type;
  const Icon = ICONS[type] ?? ClockIcon;
  const isFlag = typeof value === "boolean";
  const word = isFlag
    ? value
      ? t("editor.yes")
      : t("editor.no")
    : t(`operators.${op}`);
  const operators = criterion?.operators ?? [];

  return (
    <div className="bg-muted/50 flex min-h-11 flex-wrap items-center gap-2 rounded-lg py-1.5 ps-3 pe-1.5 text-sm">
      <span className="flex min-w-fit flex-1 items-center gap-2 font-medium">
        <Icon
          aria-hidden="true"
          className="text-muted-foreground size-4 shrink-0"
        />
        {label}
      </span>
      <span className="ms-auto flex items-center gap-2">
        {isFlag || operators.length > 1 ? (
          <SwitchWord
            className="bg-background"
            label={t("editor.operator_toggle", {
              condition: label,
              value: word,
            })}
            onClick={() => {
              const next =
                operators[(operators.indexOf(op) + 1) % operators.length];
              onChange(
                isFlag
                  ? { ...condition, value: !value }
                  : { ...condition, op: next ?? op },
              );
            }}
          >
            {word}
          </SwitchWord>
        ) : (
          <span className="text-muted-foreground">{word}</span>
        )}
        {typeof value === "number" ? (
          <Input
            aria-label={label}
            className="bg-background h-7 w-20 text-center tabular-nums"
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
            value={String(value)}
          />
        ) : null}
        {criterion?.input === "days" && typeof value === "number" ? (
          <span className="text-muted-foreground">
            {t("editor.days_unit", { count: value })}
          </span>
        ) : null}
        <Button
          aria-label={t("editor.remove_condition", { condition: label })}
          className="text-muted-foreground"
          onClick={onRemove}
          size="icon-sm"
          type="button"
          variant="ghost"
        >
          <XIcon aria-hidden="true" />
        </Button>
      </span>
      {Array.isArray(value) ? (
        <span className="basis-full pe-1.5 pb-1">
          <RolesPicker
            className="bg-background"
            known={known}
            multiple
            onChange={ids => {
              onChange({ ...condition, value: ids });
            }}
            placeholder={t("editor.pick_roles")}
            register={register}
            searchRoles={searchRoles}
            value={value}
          />
        </span>
      ) : null}
    </div>
  );
};

/**
 * Conditions as rows joined by a clickable "and" / "or". Groups sit one step
 * in, with their own joining word.
 */
export const ConditionEditor = ({
  atLimit: parentAtLimit = false,
  inGroup = false,
  onChange,
  value,
  ...context
}: ConditionEditorContext & {
  /** Set by the parent editor: the whole rule is out of room. */
  atLimit?: boolean;
  inGroup?: boolean;
  onChange: (conditions: PromotionConditions) => void;
  value: PromotionConditions;
}) => {
  const t = useTranslations("admin.role_automation.promotions");
  const atLimit =
    parentAtLimit ||
    flattenConditions(value).length >= PROMOTION_MAX_CONDITIONS;
  const limitTooltip = t("editor.max_conditions", {
    max: PROMOTION_MAX_CONDITIONS,
  });
  const other = value.match === "all" ? "any" : "all";
  const isEmpty = value.items.length === 0;

  const replace = (
    previous: PromotionCondition | PromotionConditionGroup,
    next: null | PromotionCondition | PromotionConditionGroup,
  ) => {
    onChange({
      ...value,
      items: value.items.flatMap(item =>
        item === previous ? (next ? [keepRowKey(previous, next)] : []) : [item],
      ),
    });
  };
  const add = (item: PromotionCondition | PromotionConditionGroup) => {
    onChange({ ...value, items: [...value.items, item] });
  };
  const joiner = t(value.match === "all" ? "sentence.and" : "sentence.or");

  return (
    <div className="flex flex-col gap-1.5">
      <AnimatePresence initial={false} mode="popLayout">
        {value.items.map((item, index) => (
          <m.div
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col gap-1.5"
            exit={{
              opacity: 0,
              transition: { duration: 0.14, ease: EASE },
              y: -4,
            }}
            initial={{ opacity: 0, y: -6 }}
            key={rowKey(item)}
            layout="position"
            transition={{ duration: 0.22, ease: EASE }}
          >
            {index > 0 ? (
              <SwitchWord
                className="ms-2 w-fit"
                label={t("editor.match_toggle", { match: joiner })}
                onClick={() => {
                  onChange({ ...value, match: other });
                }}
              >
                {joiner}
              </SwitchWord>
            ) : null}
            {isPromotionConditionGroup(item) ? (
              <div className="border-foreground/15 ms-2 border-s-2 ps-3">
                <ConditionEditor
                  {...context}
                  atLimit={atLimit}
                  inGroup
                  onChange={({ items, match }) => {
                    const conditions = items.flatMap(entry =>
                      isPromotionConditionGroup(entry) ? [] : [entry],
                    );
                    replace(
                      item,
                      conditions.length ? { items: conditions, match } : null,
                    );
                  }}
                  value={item}
                />
              </div>
            ) : (
              <ConditionRow
                {...context}
                condition={item}
                onChange={next => {
                  replace(item, next);
                }}
                onRemove={() => {
                  replace(item, null);
                }}
              />
            )}
          </m.div>
        ))}
        <m.div
          className="flex gap-1"
          key="add"
          layout="position"
          transition={{ duration: 0.22, ease: EASE }}
        >
          <ConditionMenu criteria={context.criteria} onPick={add}>
            <Button
              className={cn(
                "text-muted-foreground",
                isEmpty && "w-full border-dashed",
              )}
              disabled={atLimit}
              disabledTooltip={limitTooltip}
              size="sm"
              type="button"
              variant={isEmpty ? "outline" : "ghost"}
            >
              <PlusIcon aria-hidden="true" />
              {t("editor.add_condition")}
            </Button>
          </ConditionMenu>
          {inGroup || isEmpty ? null : (
            <ConditionMenu
              criteria={context.criteria}
              onPick={condition => {
                add({ items: [condition], match: other });
              }}
            >
              <Button
                className="text-muted-foreground"
                disabled={atLimit}
                disabledTooltip={limitTooltip}
                size="sm"
                type="button"
                variant="ghost"
              >
                <ListPlusIcon aria-hidden="true" />
                {t("editor.add_group")}
              </Button>
            </ConditionMenu>
          )}
        </m.div>
      </AnimatePresence>
    </div>
  );
};
