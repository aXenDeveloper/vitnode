import {
  DotsThreeOutlineIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  TrashIcon,
  TrendUpIcon,
  UserFocusIcon,
  UsersIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type {
  RoleOption,
  RoleSearch,
} from "@/components/form/fields/input-roles";
import type { UserOption } from "@/components/form/fields/input-users";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";
import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { Avatar } from "@/components/avatar";
import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { useRowOrderDataTable } from "@/components/table/row-order";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { useLastPresent } from "@/hooks/use-last-present";
import { FormFieldsPendingSkeleton } from "@/tanstack/pending/shapes";
import { RolesTabHeader } from "@/views/admin/views/core/users/roles/roles-tab-header";

import type { KnownRoles } from "./promotion-shared";
import type { RolePromotionEditorProps } from "./role-promotion-editor";
import type {
  AdminPromotionCriteria,
  AdminPromotionRule,
} from "./role-promotions-api";

import { PromotionMembersSkeleton } from "./promotion-members-skeleton";
import {
  ConditionsSentence,
  RuleSentence,
  useKnownRoles,
  usePromotionSaveError,
  useRuleText,
} from "./promotion-shared";
import { promotionRuleInputOf } from "./role-promotions-api";

const RolePromotionEditor = React.lazy(
  async () => await import("./role-promotion-editor"),
);
const PromotionMembers = React.lazy(
  async () => await import("./promotion-members"),
);
const PromotionCheck = React.lazy(
  async () => await import("./promotion-check"),
);
const PromotionSortable = React.lazy(async () => ({
  default: (await import("@/components/table/sortable-list"))
    .default<AdminPromotionRule>,
}));

const CARD_CLASS = "bg-card ring-foreground/10 rounded-xl ring-1";
const SHOWN_CONDITIONS = 3;

type RuleDialog = "check" | "delete" | "edit" | "members";

const EnabledSwitch = ({
  label,
  onSave,
  rule,
}: {
  label: string;
  onSave: RolePromotionEditorProps["onSave"];
  rule: AdminPromotionRule;
}) => {
  const t = useTranslations("admin.role_automation.promotions");
  const errorOf = usePromotionSaveError();
  const [, startTransition] = React.useTransition();
  const [enabled, setEnabled] = React.useOptimistic(rule.enabled);

  return (
    <Switch
      aria-label={t("enabled", { rule: label })}
      checked={enabled}
      onCheckedChange={next => {
        startTransition(async () => {
          setEnabled(next);
          const result = await onSave({
            id: rule.id,
            values: { ...promotionRuleInputOf(rule), enabled: next },
          });
          if ("error" in result) {
            toast.error(t("editor.error"), {
              description: errorOf(result.error.message),
            });

            return;
          }
          toast.success(t(next ? "toggle.on" : "toggle.off"), {
            description: t(next ? "toggle.on_desc" : "toggle.off_desc"),
          });
        });
      }}
    />
  );
};

const RuleCard = ({
  criteria,
  handle,
  isRunDisabled,
  isRunning,
  known,
  label,
  onOpen,
  onRun,
  onSave,
  rule,
}: {
  criteria: AdminPromotionCriteria;
  /** The drag handle, or the space it will take. */
  handle: React.ReactNode;
  /** Some rule is running, this one or another. */
  isRunDisabled: boolean;
  isRunning: boolean;
  known: KnownRoles;
  label: string;
  onOpen: (dialog: RuleDialog) => void;
  onRun: () => void;
  onSave: RolePromotionEditorProps["onSave"];
  rule: AdminPromotionRule;
}) => {
  const t = useTranslations("admin.role_automation.promotions");

  return (
    <div className="@container/rule">
      <div className="flex gap-1 p-2 pe-3 @2xl/rule:items-center @2xl/rule:gap-2">
        {handle}
        <div className="flex min-w-0 flex-1 flex-col gap-2 @2xl/rule:flex-row @2xl/rule:items-center @2xl/rule:gap-4">
          <div
            className={
              rule.enabled
                ? "flex min-w-0 flex-1 flex-col gap-0.5 py-1 transition-opacity duration-200"
                : "flex min-w-0 flex-1 flex-col gap-0.5 py-1 opacity-60 transition-opacity duration-200"
            }
          >
            <RuleSentence known={known} rule={rule} />
            <ConditionsSentence
              className="text-sm"
              conditions={rule.conditions}
              criteria={criteria}
              known={known}
              limit={SHOWN_CONDITIONS}
            />
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {rule.appliedCount > 0 ? (
              <Button
                className="text-muted-foreground me-auto font-normal @max-2xl/rule:-ms-2 @2xl/rule:me-2"
                onClick={() => {
                  onOpen("members");
                }}
                size="sm"
                variant="ghost"
              >
                <span aria-hidden="true" className="flex">
                  {rule.recentMembers.map(member => (
                    <Avatar
                      alt=""
                      className="ring-card ring-2 not-first:-ms-1.5"
                      key={member.id}
                      size={22}
                      user={member}
                    />
                  ))}
                </span>
                {t("promoted", { count: rule.appliedCount })}
              </Button>
            ) : null}
            <span className="flex items-center px-1.5 @max-2xl/rule:first:ms-auto">
              <EnabledSwitch label={label} onSave={onSave} rule={rule} />
            </span>
            <TooltipWithContent text={t("edit")}>
              <Button
                aria-label={t("edit")}
                onClick={() => {
                  onOpen("edit");
                }}
                size="icon-sm"
                variant="ghost"
              >
                <PencilIcon aria-hidden="true" weight="duotone" />
              </Button>
            </TooltipWithContent>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    aria-label={t("more_actions", { rule: label })}
                    isLoading={isRunning}
                    size="icon-sm"
                    variant="ghost"
                  />
                }
              >
                <DotsThreeOutlineIcon aria-hidden="true" weight="duotone" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem disabled={isRunDisabled} onClick={onRun}>
                  <PlayIcon aria-hidden="true" weight="duotone" />
                  {t("run.button")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    onOpen("members");
                  }}
                >
                  <UsersIcon aria-hidden="true" weight="duotone" />
                  {t("history.button")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    onOpen("check");
                  }}
                >
                  <UserFocusIcon aria-hidden="true" weight="duotone" />
                  {t("check.button")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => {
                    onOpen("delete");
                  }}
                  variant="destructive"
                >
                  <TrashIcon aria-hidden="true" weight="duotone" />
                  {t("delete.button")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>
    </div>
  );
};

const RuleDialogFrame = ({
  children,
  className,
  fallback,
  onClose,
  open,
  title,
}: {
  children: React.ReactNode;
  className: string;
  fallback: React.ReactNode;
  onClose: () => void;
  open: boolean;
  title: string;
}) => (
  <Dialog
    onOpenChange={next => {
      if (!next) onClose();
    }}
    open={open}
  >
    <DialogContent className={className}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <React.Suspense fallback={fallback}>{children}</React.Suspense>
    </DialogContent>
  </Dialog>
);

export interface RolePromotionsContentProps {
  adminUserId: AdminIdentity;
  criteria: AdminPromotionCriteria;
  onDelete: (id: number) => Promise<AdminMutationResult<true>>;
  onReorder: (ids: number[]) => Promise<void>;
  onRun: (
    id: number,
  ) => Promise<AdminMutationResult<{ applied: number; reverted: number }>>;
  onSave: RolePromotionEditorProps["onSave"];
  /** Every role the rules mention. */
  roles: RoleOption[];
  rules: AdminPromotionRule[];
  searchRoles: RoleSearch;
  searchUsers: (search: string) => Promise<UserOption[]>;
}

/** The Promotions tab: each rule as a sentence, in the order they run. */
export const RolePromotionsContent = ({
  adminUserId,
  criteria,
  onDelete,
  onReorder,
  onRun,
  onSave,
  roles,
  rules: savedRules,
  searchRoles,
  searchUsers,
}: RolePromotionsContentProps) => {
  const t = useTranslations("admin.role_automation.promotions");
  const { known } = useKnownRoles(roles);
  const textOf = useRuleText(known);
  const { reorder, rows: rules } = useRowOrderDataTable({
    edges: savedRules,
    onReorder,
  });
  const [dialog, setDialog] = React.useState<null | {
    /** Absent when creating one. */
    rule?: AdminPromotionRule;
    type: RuleDialog;
  }>(null);
  const shown = useLastPresent(dialog);
  const [runningId, setRunningId] = React.useState<null | number>(null);

  const close = () => {
    setDialog(null);
  };
  const create = () => {
    setDialog({ type: "edit" });
  };

  const run = async (rule: AdminPromotionRule) => {
    setRunningId(rule.id);
    try {
      const result = await onRun(rule.id);
      if ("error" in result) {
        toast.error(t("run.error"), { description: t("run.error_desc") });

        return;
      }
      toast.success(t("run.success"), {
        description: t("run.success_desc", result.data),
      });
    } finally {
      setRunningId(null);
    }
  };

  const renderRule = (rule: AdminPromotionRule, handle: React.ReactNode) => (
    <RuleCard
      criteria={criteria}
      handle={handle}
      isRunDisabled={runningId !== null}
      isRunning={runningId === rule.id}
      known={known}
      label={textOf(rule)}
      onOpen={type => {
        setDialog({ rule, type });
      }}
      onRun={() => {
        void run(rule);
      }}
      onSave={onSave}
      rule={rule}
    />
  );

  return (
    <div className="flex flex-col gap-6">
      <RolesTabHeader tab="promotions">
        <Button onClick={create}>
          <PlusIcon aria-hidden="true" />
          {t("create")}
        </Button>
      </RolesTabHeader>

      {rules.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <TrendUpIcon aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>{t("empty_title")}</EmptyTitle>
            <EmptyDescription>{t("empty_desc")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={create} variant="outline">
              <PlusIcon aria-hidden="true" />
              {t("create")}
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <ul className="flex flex-col gap-2">
          <React.Suspense
            fallback={rules.map(rule => (
              <li className={CARD_CLASS} key={rule.id}>
                {renderRule(
                  rule,
                  <span aria-hidden="true" className="size-8 shrink-0" />,
                )}
              </li>
            ))}
          >
            <PromotionSortable
              itemClassName={CARD_CLASS}
              items={rules}
              labelOf={textOf}
              onMove={reorder}
              renderItem={renderRule}
            />
          </React.Suspense>
        </ul>
      )}

      <RuleDialogFrame
        className="sm:max-w-lg"
        fallback={<FormFieldsPendingSkeleton rows={2} />}
        onClose={close}
        open={dialog?.type === "edit"}
        title={t(shown?.rule ? "editor.edit_title" : "editor.create_title")}
      >
        {shown?.type === "edit" ? (
          <RolePromotionEditor
            adminUserId={adminUserId}
            criteria={criteria}
            key={shown.rule?.id ?? "new"}
            onSave={onSave}
            onSaved={close}
            roles={roles}
            rule={shown.rule}
            searchRoles={searchRoles}
          />
        ) : null}
      </RuleDialogFrame>

      <RuleDialogFrame
        className="sm:max-w-2xl"
        fallback={
          <PromotionMembersSkeleton count={shown?.rule?.appliedCount ?? 1} />
        }
        onClose={close}
        open={dialog?.type === "members"}
        title={t("history.title")}
      >
        {shown?.type === "members" && shown.rule ? (
          <PromotionMembers
            adminUserId={adminUserId}
            key={shown.rule.id}
            rule={shown.rule}
          />
        ) : null}
      </RuleDialogFrame>

      <RuleDialogFrame
        className="sm:max-w-md"
        fallback={<Skeleton className="h-9 w-full" />}
        onClose={close}
        open={dialog?.type === "check"}
        title={t("check.title")}
      >
        {shown?.type === "check" && shown.rule ? (
          <PromotionCheck
            adminUserId={adminUserId}
            criteria={criteria}
            key={shown.rule.id}
            known={known}
            rule={shown.rule}
            searchUsers={searchUsers}
          />
        ) : null}
      </RuleDialogFrame>

      <ConfirmActionAlertDialog
        description={t("delete.desc")}
        icon={<TrashIcon aria-hidden weight="duotone" />}
        onOpenChange={open => {
          if (!open) close();
        }}
        onSubmit={async ({ onClose }) => {
          if (!shown?.rule) return;
          const result = await onDelete(shown.rule.id);
          if ("error" in result) {
            toast.error(t("delete.error"), {
              description: t("delete.error_desc"),
            });

            return;
          }
          toast.success(t("delete.success"), {
            description: t("delete.success_desc", {
              rule: textOf(shown.rule),
            }),
          });
          onClose();
        }}
        open={dialog?.type === "delete"}
        submitVariant="destructive"
        textSubmit={
          <>
            <TrashIcon aria-hidden="true" weight="duotone" />
            {t("delete.button")}
          </>
        }
        title={t("delete.title", {
          rule: shown?.rule ? textOf(shown.rule) : "",
        })}
      />
    </div>
  );
};
