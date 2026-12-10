import { useQuery } from "@tanstack/react-query";
import {
  HistoryIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  Trash2Icon,
  TrendingUpIcon,
  UsersIcon,
} from "lucide-react";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { RoleSearch } from "@/components/form/fields/input-roles";
import type { UserOption } from "@/components/form/fields/input-users";
import type { DataTableNavigation } from "@/components/table/navigation";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";
import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { DateFormat } from "@/components/date-format";
import { UserOptionRow } from "@/components/form/fields/input-users";
import { RoleFormat } from "@/components/role-format";
import { ContentDataTable } from "@/components/table/content";
import { DataTableNavigationProvider } from "@/components/table/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { useLastPresent } from "@/hooks/use-last-present";
import { FormFieldsPendingSkeleton } from "@/tanstack/pending/shapes";

import type { KnownRoles } from "./promotion-shared";
import type { RolePromotionEditorProps } from "./role-promotion-editor";
import type {
  AdminPromotionCriteria,
  AdminPromotionRule,
} from "./role-promotions-api";

import {
  ConditionSummary,
  flattenConditions,
  RoleName,
  useKnownRoles,
} from "./promotion-shared";
import { adminPromotionHistoryQuery } from "./role-promotions-api";

const RolePromotionEditor = React.lazy(
  async () => await import("./role-promotion-editor"),
);

const STATIC_NAVIGATION: DataTableNavigation = {
  navigate: () => undefined,
  searchParams: new URLSearchParams(),
};

const SUMMARY_LIMIT = 2;

const RuleSummary = ({
  criteria,
  known,
  rule,
}: {
  criteria: AdminPromotionCriteria;
  known: KnownRoles;
  rule: AdminPromotionRule;
}) => {
  const t = useTranslations("admin.role_automation.promotions");
  const conditions = flattenConditions(rule.conditions);
  const shown = conditions.slice(0, SUMMARY_LIMIT);

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="font-medium">{rule.name}</span>
      <span className="text-muted-foreground flex flex-wrap items-center gap-x-1 text-sm leading-relaxed">
        {shown.map(({ condition, path }, index) => (
          <React.Fragment key={path.join("-")}>
            {index > 0 ? (
              <span>
                {rule.conditions.match === "all"
                  ? t("summary.and")
                  : t("summary.or")}
              </span>
            ) : null}
            <ConditionSummary
              condition={condition}
              criteria={criteria}
              known={known}
            />
          </React.Fragment>
        ))}
        {conditions.length > SUMMARY_LIMIT ? (
          <span>
            {t("summary.more", { count: conditions.length - SUMMARY_LIMIT })}
          </span>
        ) : null}
      </span>
      <span className="flex flex-wrap items-center gap-1.5 text-sm">
        <span>{t(`actions.${rule.action}`)}:</span>
        <RoleFormat role={rule.role} />
        {rule.durationDays === null ? null : (
          <span className="text-muted-foreground">
            {t("duration", { days: rule.durationDays })}
          </span>
        )}
      </span>
    </div>
  );
};

const HistorySheet = ({
  adminUserId,
  onOpenChange,
  rule,
}: {
  adminUserId: AdminIdentity;
  onOpenChange: (open: boolean) => void;
  rule: AdminPromotionRule | null;
}) => {
  const t = useTranslations("admin.role_automation.promotions.history");
  const shown = useLastPresent(rule);
  const query = useQuery({
    ...adminPromotionHistoryQuery({ adminUserId, id: shown?.id ?? 0 }),
    enabled: shown !== null,
  });

  return (
    <Sheet onOpenChange={onOpenChange} open={rule !== null}>
      <SheetContent className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
        <SheetHeader className="border-b pe-14">
          <SheetTitle className="text-balance">{t("title")}</SheetTitle>
          <SheetDescription className="leading-relaxed text-pretty">
            {t("desc", { name: shown?.name ?? "" })}
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-5">
          {query.isPending ? (
            <div aria-hidden="true" className="flex flex-col gap-3">
              {Array.from({ length: 5 }, (_, index) => (
                <Skeleton className="h-6 w-full" key={index} />
              ))}
            </div>
          ) : query.isError ? (
            <Empty role="alert">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <HistoryIcon />
                </EmptyMedia>
                <EmptyTitle>{t("error")}</EmptyTitle>
              </EmptyHeader>
              <Button
                isLoading={query.isFetching}
                onClick={() => {
                  void query.refetch();
                }}
                variant="outline"
              >
                <HistoryIcon aria-hidden="true" />
                {t("retry")}
              </Button>
            </Empty>
          ) : query.data.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <UsersIcon />
                </EmptyMedia>
                <EmptyTitle>{t("empty_title")}</EmptyTitle>
                <EmptyDescription>{t("empty_desc")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ul className="flex flex-col gap-3">
              {query.data.map(item => (
                <li
                  className="flex items-center justify-between gap-3"
                  key={`${item.user.id}-${item.appliedAt}`}
                >
                  <UserOptionRow user={item.user} />
                  <span className="text-muted-foreground shrink-0 text-sm">
                    <DateFormat date={item.appliedAt} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
};

/** The rule editor Dialog, its form loaded on open. */
const EditorDialog = ({
  editorProps,
  onOpenChange,
  open,
  rule,
}: {
  editorProps: Omit<RolePromotionEditorProps, "onSaved" | "rule">;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  rule?: AdminPromotionRule;
}) => {
  const t = useTranslations("admin.role_automation.promotions.editor");

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {rule ? t("edit_title") : t("create_title")}
          </DialogTitle>
          <DialogDescription className="leading-relaxed text-pretty">
            {t("desc")}
          </DialogDescription>
        </DialogHeader>
        <React.Suspense fallback={<FormFieldsPendingSkeleton rows={6} />}>
          {open ? (
            <RolePromotionEditor
              {...editorProps}
              key={rule?.id ?? "new"}
              onSaved={() => {
                onOpenChange(false);
              }}
              rule={rule}
            />
          ) : null}
        </React.Suspense>
      </DialogContent>
    </Dialog>
  );
};

export interface RolePromotionsContentProps {
  adminUserId: AdminIdentity;
  criteria: AdminPromotionCriteria;
  onDelete: (id: number) => Promise<AdminMutationResult<true>>;
  onReorder: (ids: number[]) => Promise<void>;
  onRun: (
    id: number,
  ) => Promise<AdminMutationResult<{ applied: number; reverted: number }>>;
  onSave: RolePromotionEditorProps["onSave"];
  rules: AdminPromotionRule[];
  searchRoles: RoleSearch;
  searchUsers: (search: string) => Promise<UserOption[]>;
}

/** The Promotions tab: rules in the order they run, with their editor. */
export const RolePromotionsContent = ({
  adminUserId,
  criteria,
  onDelete,
  onReorder,
  onRun,
  onSave,
  rules,
  searchRoles,
  searchUsers,
}: RolePromotionsContentProps) => {
  const t = useTranslations("admin.role_automation.promotions");
  const { known } = useKnownRoles(searchRoles);
  const [editor, setEditor] = React.useState<{
    open: boolean;
    rule?: AdminPromotionRule;
  }>({ open: false });
  const [history, setHistory] = React.useState<AdminPromotionRule | null>(null);
  const [openDeleting, setDeleting] = React.useState<AdminPromotionRule | null>(
    null,
  );
  const deleting = useLastPresent(openDeleting);
  const [runningId, setRunningId] = React.useState<null | number>(null);

  const editorProps = {
    adminUserId,
    criteria,
    onSave,
    searchRoles,
    searchUsers,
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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button
          onClick={() => {
            setEditor({ open: true });
          }}
        >
          <PlusIcon aria-hidden="true" />
          {t("create")}
        </Button>
      </div>

      <DataTableNavigationProvider value={STATIC_NAVIGATION}>
        <ContentDataTable<AdminPromotionRule>
          columns={[
            {
              id: "rule",
              cell: ({ row }) => (
                <RuleSummary criteria={criteria} known={known} rule={row} />
              ),
              className: "min-w-72 whitespace-normal",
              header: t("columns.rule"),
            },
            {
              id: "who",
              cell: ({ row }) =>
                row.fromRoleIds.length === 0 ? (
                  <span className="text-muted-foreground text-sm">
                    {t("who_everyone")}
                  </span>
                ) : (
                  <span className="flex flex-col gap-1">
                    {row.fromRoleIds.map(id => (
                      <RoleName id={id} key={id} known={known} />
                    ))}
                  </span>
                ),
              header: t("columns.who"),
            },
            {
              id: "mode",
              cell: ({ row }) => (
                <div className="flex flex-wrap gap-1">
                  <Badge variant="outline">{t(`modes.${row.mode}`)}</Badge>
                  {row.enabled ? (
                    <Badge variant="success">{t("enabled")}</Badge>
                  ) : (
                    <Badge variant="secondary">{t("disabled")}</Badge>
                  )}
                </div>
              ),
              header: t("columns.mode"),
            },
            {
              id: "applied",
              cell: ({ row }) => (
                <div className="flex flex-col gap-1 text-sm">
                  <span className="tabular-nums">
                    {t("applied_count", { count: row.appliedCount })}
                  </span>
                  <span className="text-muted-foreground">
                    {row.lastRunAt ? (
                      <DateFormat date={row.lastRunAt} />
                    ) : (
                      t("never_run")
                    )}
                  </span>
                </div>
              ),
              header: t("columns.applied"),
            },
            {
              align: "right",
              cell: ({ row }) => (
                <div
                  aria-label={t("actions_label", { name: row.name })}
                  className="flex justify-end gap-1"
                  role="group"
                >
                  <TooltipWithContent text={t("run.button")}>
                    <Button
                      aria-label={t("run.button")}
                      disabled={runningId !== null && runningId !== row.id}
                      isLoading={runningId === row.id}
                      onClick={() => {
                        void run(row);
                      }}
                      size="icon"
                      variant="ghost"
                    >
                      <PlayIcon aria-hidden="true" />
                    </Button>
                  </TooltipWithContent>
                  <TooltipWithContent text={t("history.button")}>
                    <Button
                      aria-label={t("history.button")}
                      onClick={() => {
                        setHistory(row);
                      }}
                      size="icon"
                      variant="ghost"
                    >
                      <HistoryIcon aria-hidden="true" />
                    </Button>
                  </TooltipWithContent>
                  <TooltipWithContent text={t("edit")}>
                    <Button
                      aria-label={t("edit")}
                      onClick={() => {
                        setEditor({ open: true, rule: row });
                      }}
                      size="icon"
                      variant="ghost"
                    >
                      <PencilIcon aria-hidden="true" />
                    </Button>
                  </TooltipWithContent>
                  <TooltipWithContent text={t("delete.button")}>
                    <Button
                      aria-label={t("delete.button")}
                      onClick={() => {
                        setDeleting(row);
                      }}
                      size="icon"
                      variant="destructive"
                    >
                      <Trash2Icon aria-hidden="true" />
                    </Button>
                  </TooltipWithContent>
                </div>
              ),
              className: "w-44",
              header: "",
              id: "actions",
            },
          ]}
          customNoResults={{
            description: t("empty_desc"),
            icon: <TrendingUpIcon />,
            title: t("empty_title"),
          }}
          edges={rules}
          id="role-promotions-table"
          order={{ defaultOrder: { column: "position", order: "asc" } }}
          reorderable={{
            getRowLabel: row => row.name,
            onReorder: async ids => {
              await onReorder(ids);
            },
          }}
        />
      </DataTableNavigationProvider>

      <EditorDialog
        editorProps={editorProps}
        onOpenChange={open => {
          setEditor(previous => ({ ...previous, open }));
        }}
        open={editor.open}
        rule={editor.rule}
      />

      <HistorySheet
        adminUserId={adminUserId}
        onOpenChange={open => {
          if (!open) setHistory(null);
        }}
        rule={history}
      />

      <ConfirmActionAlertDialog
        description={t("delete.desc")}
        icon={<Trash2Icon />}
        onOpenChange={open => {
          if (!open) setDeleting(null);
        }}
        onSubmit={async ({ onClose }) => {
          if (!deleting) return;
          const result = await onDelete(deleting.id);
          if ("error" in result) {
            toast.error(t("delete.error"), {
              description: t("delete.error_desc"),
            });

            return;
          }
          toast.success(t("delete.success"), {
            description: t("delete.success_desc", { name: deleting.name }),
          });
          onClose();
        }}
        open={openDeleting !== null}
        submitVariant="destructive"
        textSubmit={
          <>
            <Trash2Icon aria-hidden="true" />
            {t("delete.button")}
          </>
        }
        title={t("delete.title", { name: deleting?.name ?? "" })}
      />
    </div>
  );
};
