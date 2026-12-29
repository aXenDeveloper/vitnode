import { FlagIcon, PencilIcon, TrashIcon } from "@phosphor-icons/react/ssr";
import { MODERATION_LIMITS } from "@vitnode/api/lib/moderation/const";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Sheet } from "@/components/ui/sheet";
import { useLastPresent } from "@/hooks/use-last-present";
import { FormSheetContent } from "@/views/admin/views/core/shared/form-sheet-content";
import { IconAction } from "@/views/admin/views/core/shared/icon-action";
import { LimitedCreateButton } from "@/views/admin/views/core/shared/limited-create-button";
import { StaticDataTable } from "@/views/admin/views/core/shared/static-data-table";
import { resolveReasonText } from "@/views/moderation/report-reasons-query";

import type { ReportReasonFormProps } from "./report-reason-form";
import type { AdminReportReason } from "./report-reasons-query";

const ReportReasonForm = React.lazy(
  async () => await import("./report-reason-form"),
);

export interface ReportReasonsContentProps {
  onDelete: (id: number) => Promise<AdminMutationResult<true>>;
  onReorder: (ids: number[]) => Promise<void>;
  onSave: ReportReasonFormProps["onSave"];
  permissions: { canDelete: boolean; canEdit: boolean };
  reasons: AdminReportReason[];
}

export type ReportReasonSheetState =
  | { mode: "create" }
  | { mode: "edit"; reason: AdminReportReason };

const DeleteReasonDialog = ({
  onClose,
  onDelete,
  reason: openReason,
}: {
  onClose: () => void;
  onDelete: ReportReasonsContentProps["onDelete"];
  reason: AdminReportReason | null;
}) => {
  const t = useTranslations("admin.moderation.report_reasons.delete");
  const reason = useLastPresent(openReason);
  const locale = useLocale();
  const title = reason ? resolveReasonText(reason.title, locale) : "";

  return (
    <ConfirmActionAlertDialog
      description={t("desc")}
      icon={<TrashIcon aria-hidden weight="duotone" />}
      onOpenChange={open => {
        if (!open) onClose();
      }}
      onSubmit={async () => {
        if (!reason) return;
        const result = await onDelete(reason.id);
        if ("error" in result) {
          toast.error(t("error"), {
            description:
              result.error.status === 409 ? t("last_reason") : t("unknown"),
          });

          return;
        }
        toast.success(t("success"), {
          description: t("success_desc", { reason: title }),
        });
        onClose();
      }}
      open={openReason !== null}
      textSubmit={t("confirm")}
      title={t("title", { reason: title })}
    />
  );
};

export const CreateReportReasonButton = ({
  count,
  onCreate,
}: {
  count: number;
  onCreate: () => void;
}) => {
  const t = useTranslations("admin.moderation.report_reasons");

  return (
    <LimitedCreateButton
      count={count}
      limitText={t("limit", { max: MODERATION_LIMITS.maxReportReasons })}
      max={MODERATION_LIMITS.maxReportReasons}
      onCreate={onCreate}
    >
      {t("create")}
    </LimitedCreateButton>
  );
};

export const ReportReasonsContent = ({
  onDelete,
  onOpenSheet,
  onReorder,
  onSave,
  onSheetOpenChange,
  permissions,
  reasons,
  sheet,
  sheetOpen,
}: ReportReasonsContentProps & {
  onOpenSheet: (state: ReportReasonSheetState) => void;
  onSheetOpenChange: (open: boolean) => void;
  sheet: ReportReasonSheetState;
  sheetOpen: boolean;
}) => {
  const t = useTranslations("admin.moderation.report_reasons");
  const locale = useLocale();
  const [deleting, setDeleting] = React.useState<AdminReportReason | null>(
    null,
  );

  return (
    <>
      <StaticDataTable<AdminReportReason>
        columns={[
          {
            accessorKey: "title",
            cell: ({ row }) => {
              const description = resolveReasonText(row.description, locale);

              return (
                <span className="flex min-w-0 flex-col gap-0.5 whitespace-normal">
                  <span className="font-medium text-pretty">
                    {resolveReasonText(row.title, locale)}
                  </span>
                  {description ? (
                    <span className="text-muted-foreground text-sm leading-relaxed text-pretty">
                      {description}
                    </span>
                  ) : null}
                </span>
              );
            },
            className: "min-w-48",
            header: t("columns.reason"),
          },
          {
            accessorKey: "requiresDetails",
            cell: ({ row }) =>
              row.requiresDetails ? (
                <Badge variant="warning">{t("details_required")}</Badge>
              ) : (
                <span className="text-muted-foreground text-sm">
                  {t("details_optional")}
                </span>
              ),
            className: "w-32",
            header: t("columns.details"),
          },
          {
            align: "right",
            cell: ({ row }) => {
              const title = resolveReasonText(row.title, locale);

              return (
                <div
                  aria-label={t("actions.label", { reason: title })}
                  className="flex justify-end gap-1"
                  role="group"
                >
                  {permissions.canEdit ? (
                    <IconAction
                      aria-label={`${t("actions.edit")}: ${title}`}
                      onClick={() => {
                        onOpenSheet({ mode: "edit", reason: row });
                      }}
                      tooltip={t("actions.edit")}
                    >
                      <PencilIcon aria-hidden weight="duotone" />
                    </IconAction>
                  ) : null}
                  {permissions.canDelete ? (
                    <IconAction
                      aria-label={`${t("actions.delete")}: ${title}`}
                      onClick={() => {
                        setDeleting(row);
                      }}
                      tooltip={t("actions.delete")}
                      variant="destructive"
                    >
                      <TrashIcon aria-hidden weight="duotone" />
                    </IconAction>
                  ) : null}
                </div>
              );
            },
            className: "w-24",
            header: "",
            id: "actions",
          },
        ]}
        customNoResults={{
          illustration: "reports",
          description: t("desc"),
          icon: <FlagIcon aria-hidden weight="duotone" />,
          title: t("title"),
        }}
        edges={reasons}
        id="report-reasons-table"
        order={{ defaultOrder: { column: "position", order: "asc" } }}
        reorderable={{
          disabled: !permissions.canEdit,
          getRowLabel: row => resolveReasonText(row.title, locale),
          onReorder,
        }}
      />

      <Sheet onOpenChange={onSheetOpenChange} open={sheetOpen}>
        <FormSheetContent
          description={t("form.sheet_desc")}
          title={
            sheet.mode === "edit"
              ? t("form.edit_title")
              : t("form.create_title")
          }
        >
          <ReportReasonForm
            key={sheet.mode === "edit" ? sheet.reason.id : "new"}
            onSave={onSave}
            onSaved={() => {
              onSheetOpenChange(false);
            }}
            reason={sheet.mode === "edit" ? sheet.reason : undefined}
          />
        </FormSheetContent>
      </Sheet>

      <DeleteReasonDialog
        onClose={() => {
          setDeleting(null);
        }}
        onDelete={onDelete}
        reason={deleting}
      />
    </>
  );
};
