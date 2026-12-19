import type {
  PromotionRuleAction,
  PromotionRuleMode,
} from "@vitnode/api/lib/shared/role-automation";

import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CaretRightIcon,
  FloppyDiskIcon,
} from "@phosphor-icons/react/ssr";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  flattenConditions,
  ROLE_GRANT_MAX_DAYS,
} from "@vitnode/api/lib/shared/role-automation";
import { cn } from "cn";
import { AnimatePresence, MotionConfig } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { toast } from "sonner";
import { useDebounce } from "use-debounce";
import { useTranslations } from "use-intl";

import type {
  RoleOption,
  RoleSearch,
} from "@/components/form/fields/input-roles";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";
import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { Avatar } from "@/components/avatar";
import { AutoFormTip } from "@/components/form/common/tip";
import { MotionFeatures } from "@/components/motion-features";
import { AutoHeight } from "@/components/ui/auto-height";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { DialogFooter, useDialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  ADMIN_ROLE_PROMOTIONS_SCREEN,
  adminScopedQueryKey,
} from "@/views/admin/views/core/shared/admin-scope";

import type {
  AdminPromotionCriteria,
  AdminPromotionRule,
  AdminPromotionRuleDraft,
  AdminPromotionRuleInput,
} from "./role-promotions-api";

import { ConditionEditor, EASE } from "./promotion-conditions";
import {
  RolesPicker,
  RuleSentence,
  useKnownRoles,
  usePromotionSaveError,
  useRuleText,
} from "./promotion-shared";
import {
  previewAdminPromotionRule,
  promotionRuleInputOf,
} from "./role-promotions-api";

const NAME_MAX = 255;
const DEFAULT_DAYS = 30;

const STEPS = ["who", "when", "what"] as const;
type Step = (typeof STEPS)[number];

const ACTIONS = ["add_secondary", "set_primary", "remove_secondary"] as const;

const EMPTY_RULE: AdminPromotionRuleDraft = {
  action: "add_secondary",
  conditions: { items: [], match: "all" },
  durationDays: null,
  enabled: true,
  excludeRoleIds: [],
  fromRoleIds: [],
  mode: "once",
  name: "",
  roleId: null,
  stopProcessing: false,
};

/** Conditions the API can run: at least one, and no role condition left empty. */
const hasUsableConditions = ({ conditions }: AdminPromotionRuleDraft) => {
  const all = flattenConditions(conditions);

  return (
    all.length > 0 &&
    all.every(({ value }) => !Array.isArray(value) || value.length > 0)
  );
};

const StepBar = ({
  onSelect,
  step,
}: {
  onSelect: (step: Step) => void;
  step: Step;
}) => {
  const t = useTranslations("admin.role_automation.promotions.editor.steps");

  return (
    <ol className="flex gap-1.5">
      {STEPS.map((id, position) => (
        <li className="flex-1" key={id}>
          <button
            aria-current={id === step ? "step" : undefined}
            className="focus-visible:ring-ring/50 flex w-full flex-col gap-1.5 rounded-sm py-1 text-start text-sm font-medium outline-none focus-visible:ring-3"
            onClick={() => {
              onSelect(id);
            }}
            type="button"
          >
            <span className="bg-muted relative h-1 w-full overflow-hidden rounded-full">
              <span
                className={cn(
                  "bg-primary absolute inset-0 origin-left rounded-full transition-[scale] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none rtl:origin-right",
                  position <= STEPS.indexOf(step) ? "scale-x-100" : "scale-x-0",
                )}
              />
            </span>
            <span
              className={cn(
                "transition-colors duration-150",
                id === step ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {t(id)}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
};

/** "3 members match", counted again as the rule changes. */
const Matching = ({
  adminUserId,
  draft,
  id,
}: {
  adminUserId: AdminIdentity;
  draft: AdminPromotionRuleDraft;
  id?: number;
}) => {
  const t = useTranslations("admin.role_automation.promotions.preview");
  const usable = hasUsableConditions(draft);
  const rule: AdminPromotionRuleDraft = {
    ...draft,
    durationDays:
      draft.action === "remove_secondary" ? null : draft.durationDays,
    name: "-",
  };
  // Compared as text: every render builds a new object.
  const [debounced] = useDebounce(JSON.stringify(rule), 400);
  const counted = JSON.parse(debounced) as AdminPromotionRuleDraft;
  const query = useQuery({
    enabled: usable && hasUsableConditions(counted),
    placeholderData: keepPreviousData,
    queryFn: async () => await previewAdminPromotionRule({ id, rule: counted }),
    queryKey: adminScopedQueryKey(
      ADMIN_ROLE_PROMOTIONS_SCREEN,
      adminUserId,
      "preview",
      id ?? null,
      debounced,
    ),
    retry: false,
  });

  if (!usable || (query.isError && !query.data)) return null;
  if (query.isPending) return <Skeleton className="h-5 w-32" />;

  return (
    <span
      aria-busy={query.isFetching}
      aria-live="polite"
      className="text-muted-foreground flex items-center gap-2 text-sm"
    >
      {query.data.sample.length > 0 ? (
        <span aria-hidden="true" className="flex shrink-0">
          {query.data.sample.slice(0, 3).map(user => (
            <Avatar
              alt=""
              className="ring-background ring-2 not-first:-ms-1.5"
              key={user.id}
              size={22}
              user={user}
            />
          ))}
        </span>
      ) : null}
      <span className="flex items-center gap-1 whitespace-nowrap">
        {t.rich("matching", {
          count: query.data.matching,
          number: () => <SlidingNumber value={query.data.matching} />,
        })}
      </span>
    </span>
  );
};

const SettingRow = ({
  children,
  label,
}: {
  children: React.ReactNode;
  label: React.ReactNode;
}) => (
  <div className="flex min-h-9 items-center justify-between gap-4">
    <span className="flex items-center gap-1.5">{label}</span>
    {children}
  </div>
);

interface StepProps extends Pick<
  React.ComponentProps<typeof RolesPicker>,
  "known" | "register" | "searchRoles"
> {
  draft: AdminPromotionRuleDraft;
  update: (patch: Partial<AdminPromotionRuleDraft>) => void;
}

/** Whose roles the rule looks at, and who it leaves out. */
const WhoStep = ({ draft, update, ...pickerProps }: StepProps) => {
  const t = useTranslations("admin.role_automation.promotions.editor");

  return (
    <>
      <RolesPicker
        {...pickerProps}
        multiple
        onChange={fromRoleIds => {
          update({ fromRoleIds });
        }}
        placeholder={t("everyone")}
        value={draft.fromRoleIds}
      />
      <Collapsible defaultOpen={draft.excludeRoleIds.length > 0}>
        <CollapsibleTrigger
          render={
            <Button
              className="text-muted-foreground group -ms-2"
              size="sm"
              type="button"
              variant="ghost"
            />
          }
        >
          <CaretRightIcon
            aria-hidden="true"
            className="transition-[rotate] duration-200 group-data-panel-open:rotate-90 motion-reduce:transition-none"
            weight="duotone"
          />
          {t("exclude")}
        </CollapsibleTrigger>
        <CollapsibleContent>
          <RolesPicker
            {...pickerProps}
            className="mt-2"
            multiple
            onChange={excludeRoleIds => {
              update({ excludeRoleIds });
            }}
            placeholder={t("nobody")}
            value={draft.excludeRoleIds}
          />
        </CollapsibleContent>
      </Collapsible>
    </>
  );
};

/** What happens to a matching member, and for how long. */
const WhatStep = ({ draft, update, ...pickerProps }: StepProps) => {
  const t = useTranslations("admin.role_automation.promotions.editor");
  const ids = React.useId();
  const { roleId } = draft;

  return (
    <>
      <ToggleGroup
        aria-label={t("action")}
        className="w-full"
        onValueChange={([next]) => {
          if (next) update({ action: next as PromotionRuleAction });
        }}
        value={[draft.action]}
      >
        {ACTIONS.map(action => (
          <ToggleGroupItem className="flex-auto" key={action} value={action}>
            {t(`actions.${action}`)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <RolesPicker
        {...pickerProps}
        onChange={([next]) => {
          update({ roleId: next ?? null });
        }}
        placeholder={t("target_role_placeholder")}
        value={roleId === null ? [] : [roleId]}
      />
      <div className="flex flex-col gap-1">
        {draft.action === "remove_secondary" ? null : (
          <>
            <SettingRow
              label={
                <span className="text-sm font-medium">{t("duration")}</span>
              }
            >
              <span className="flex items-center gap-2">
                {draft.durationDays === null ? null : (
                  <Input
                    aria-label={t("duration_days")}
                    className="w-18 text-center tabular-nums transition-[opacity,translate] duration-200 motion-reduce:transition-none starting:translate-x-1.5 starting:opacity-0"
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
                )}
                <ToggleGroup
                  aria-label={t("duration")}
                  onValueChange={([next]) => {
                    if (next) {
                      update({
                        durationDays:
                          next === "forever"
                            ? null
                            : (draft.durationDays ?? DEFAULT_DAYS),
                      });
                    }
                  }}
                  value={[draft.durationDays === null ? "forever" : "days"]}
                >
                  <ToggleGroupItem value="forever">
                    {t("forever")}
                  </ToggleGroupItem>
                  <ToggleGroupItem value="days">{t("limited")}</ToggleGroupItem>
                </ToggleGroup>
              </span>
            </SettingRow>
            <SettingRow
              label={<Label htmlFor={`${ids}-sync`}>{t("sync")}</Label>}
            >
              <Switch
                checked={draft.mode === "sync"}
                id={`${ids}-sync`}
                onCheckedChange={checked => {
                  const mode: PromotionRuleMode = checked ? "sync" : "once";
                  update({ mode });
                }}
              />
            </SettingRow>
          </>
        )}
        <SettingRow
          label={
            <>
              <Label htmlFor={`${ids}-stop`} id={`${ids}-stop-label`}>
                {t("stop_processing")}
              </Label>
              <AutoFormTip labelId={`${ids}-stop-label`}>
                {t("stop_processing_tip")}
              </AutoFormTip>
            </>
          }
        >
          <Switch
            checked={draft.stopProcessing}
            id={`${ids}-stop`}
            onCheckedChange={stopProcessing => {
              update({ stopProcessing });
            }}
          />
        </SettingRow>
      </div>
      <p className="bg-muted/50 rounded-lg px-3 py-2.5 text-sm">
        <RuleSentence known={pickerProps.known} rule={draft} />
      </p>
    </>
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
  /** Roles the screen already knows by id. */
  roles: RoleOption[];
  rule?: AdminPromotionRule;
  searchRoles: RoleSearch;
}

/** The rule form, inside a Dialog: who it is for, when it applies, what happens. */
const RolePromotionEditor = ({
  adminUserId,
  criteria,
  onSave,
  onSaved,
  roles,
  rule,
  searchRoles,
}: RolePromotionEditorProps) => {
  const t = useTranslations("admin.role_automation.promotions.editor");
  const { setIsDirty } = useDialog();
  const { known, register } = useKnownRoles(roles);
  const textOf = useRuleText(known);
  const errorOf = usePromotionSaveError();
  const ids = React.useId();
  const [draft, setDraft] = React.useState<AdminPromotionRuleDraft>(() =>
    rule ? promotionRuleInputOf(rule) : EMPTY_RULE,
  );
  const [step, setStep] = React.useState<Step>(rule ? "when" : "who");
  const [direction, setDirection] = React.useState(1);
  const [isPending, startTransition] = React.useTransition();
  const index = STEPS.indexOf(step);
  const canSave = rule !== undefined || index === STEPS.length - 1;
  const { roleId } = draft;

  const update = (patch: Partial<AdminPromotionRuleDraft>) => {
    setDraft(previous => ({ ...previous, ...patch }));
    setIsDirty?.(true);
  };
  const go = (next: Step | undefined) => {
    if (!next || next === step) return;
    setDirection(STEPS.indexOf(next) > index ? 1 : -1);
    setStep(next);
  };

  const onSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSave) {
      go(STEPS[index + 1]);

      return;
    }
    if (roleId === null || !hasUsableConditions(draft)) return;
    // Rules are named after what they do, unless someone named one by hand.
    const hasOwnName = rule !== undefined && rule.name !== textOf(rule);
    const values: AdminPromotionRuleInput = {
      ...draft,
      durationDays:
        draft.action === "remove_secondary" ? null : draft.durationDays,
      name: hasOwnName ? rule.name : textOf(draft).slice(0, NAME_MAX),
      roleId,
    };
    startTransition(async () => {
      const result = await onSave({ id: rule?.id, values });
      if ("error" in result) {
        toast.error(t("error"), {
          description: errorOf(result.error.message),
        });

        return;
      }
      setIsDirty?.(false);
      toast.success(rule ? t("saved_edit") : t("saved_create"), {
        description: t("saved_desc"),
      });
      onSaved();
    });
  };

  const pickerProps = { known, register, searchRoles };
  const panel: Record<Step, React.ReactNode> = {
    what: <WhatStep {...pickerProps} draft={draft} update={update} />,
    when: (
      <ConditionEditor
        {...pickerProps}
        criteria={criteria}
        onChange={conditions => {
          update({ conditions });
        }}
        value={draft.conditions}
      />
    ),
    who: <WhoStep {...pickerProps} draft={draft} update={update} />,
  };

  return (
    <MotionConfig reducedMotion="user">
      <MotionFeatures withLayoutAndDrag>
        <form className="flex flex-col gap-5" noValidate onSubmit={onSubmit}>
          <StepBar onSelect={go} step={step} />

          <div className="-mx-2 -my-1">
            <AutoHeight>
              <AnimatePresence
                custom={direction}
                initial={false}
                mode="popLayout"
              >
                <m.div
                  animate="center"
                  className="flex min-h-40 flex-col gap-4 px-2 py-1"
                  custom={direction}
                  exit="exit"
                  initial="enter"
                  key={step}
                  transition={{ duration: 0.22, ease: EASE }}
                  variants={{
                    center: { opacity: 1, x: 0 },
                    enter: (way: number) => ({ opacity: 0, x: way * 16 }),
                    exit: (way: number) => ({
                      opacity: 0,
                      transition: { duration: 0.14, ease: EASE },
                      x: way * -16,
                    }),
                  }}
                >
                  <h3
                    className="flex items-center gap-1.5 font-medium"
                    id={`${ids}-${step}`}
                  >
                    {t(`titles.${step}`)}
                    {step === "who" ? (
                      <AutoFormTip labelId={`${ids}-${step}`}>
                        {t("who_tip")}
                      </AutoFormTip>
                    ) : null}
                  </h3>
                  {panel[step]}
                </m.div>
              </AnimatePresence>
            </AutoHeight>
          </div>

          <DialogFooter className="sm:items-center">
            <span className="me-auto flex min-h-6 items-center max-sm:order-last max-sm:mx-auto">
              <Matching adminUserId={adminUserId} draft={draft} id={rule?.id} />
            </span>
            {index > 0 ? (
              <Button
                onClick={() => {
                  go(STEPS[index - 1]);
                }}
                type="button"
                variant="ghost"
              >
                <ArrowLeftIcon
                  aria-hidden="true"
                  className="rtl:rotate-180"
                  weight="duotone"
                />
                {t("back")}
              </Button>
            ) : null}
            {canSave && index < STEPS.length - 1 ? (
              <Button
                onClick={() => {
                  go(STEPS[index + 1]);
                }}
                type="button"
                variant="outline"
              >
                {t("next")}
                <ArrowRightIcon
                  aria-hidden="true"
                  className="rtl:rotate-180"
                  weight="duotone"
                />
              </Button>
            ) : null}
            {canSave ? (
              <Button
                disabled={roleId === null || !hasUsableConditions(draft)}
                disabledTooltip={t("incomplete")}
                isLoading={isPending}
                key="submit"
                type="submit"
              >
                <FloppyDiskIcon aria-hidden="true" weight="duotone" />
                {t("save")}
              </Button>
            ) : (
              <Button key="submit" type="submit">
                {t("next")}
                <ArrowRightIcon
                  aria-hidden="true"
                  className="rtl:rotate-180"
                  weight="duotone"
                />
              </Button>
            )}
          </DialogFooter>
        </form>
      </MotionFeatures>
    </MotionConfig>
  );
};

export default RolePromotionEditor;
