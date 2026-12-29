import { GaugeIcon, PencilIcon, TrashIcon } from "@phosphor-icons/react/ssr";
import { WARNING_LIMITS } from "@vitnode/api/lib/moderation/warnings";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { ColumnDef } from "@/components/table/data-table-content";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Sheet } from "@/components/ui/sheet";
import { useLastPresent } from "@/hooks/use-last-present";
import { FormSheetContent } from "@/views/admin/views/core/shared/form-sheet-content";
import { IconAction } from "@/views/admin/views/core/shared/icon-action";
import { LimitedCreateButton } from "@/views/admin/views/core/shared/limited-create-button";
import { StaticDataTable } from "@/views/admin/views/core/shared/static-data-table";
import { SuspensionDuration } from "@/views/moderation/warnings/warning-format";

import type { WarningThresholdFormProps } from "./warning-threshold-form";
import type { AdminWarningThreshold } from "./warnings-admin-api";

const WarningThresholdForm = React.lazy(
  async () => await import("./warning-threshold-form"),
);

export type WarningThresholdSheetState =
  | { mode: "create" }
  | { mode: "edit"; threshold: AdminWarningThreshold };

export const CreateWarningThresholdButton = ({
  count,
  onCreate,
}: {
  count: number;
  onCreate: () => void;
}) => {
  const t = useTranslations("admin.moderation.warning_thresholds");

  return (
    <LimitedCreateButton
      count={count}
      limitText={t("limit", { max: WARNING_LIMITS.maxThresholds })}
      max={WARNING_LIMITS.maxThresholds}
      onCreate={onCreate}
    >
      {t("create")}
    </LimitedCreateButton>
  );
};

export const WarningThresholdsContent = ({
  canEdit,
  onDelete,
  onOpenSheet,
  onSave,
  onSheetOpenChange,
  sheet,
  sheetOpen,
  thresholds,
}: {
  canEdit: boolean;
  onDelete: (id: number) => Promise<AdminMutationResult<true>>;
  onOpenSheet: (state: WarningThresholdSheetState) => void;
  onSave: WarningThresholdFormProps["onSave"];
  onSheetOpenChange: (open: boolean) => void;
  sheet: WarningThresholdSheetState;
  sheetOpen: boolean;
  thresholds: AdminWarningThreshold[];
}) => {
  const t = useTranslations("admin.moderation.warning_thresholds");
  const [openDeleting, setDeleting] =
    React.useState<AdminWarningThreshold | null>(null);
  const deleting = useLastPresent(openDeleting);

  const columns: ColumnDef<AdminWarningThreshold>[] = [
    {
      accessorKey: "points",
      cell: ({ row }) => (
        <span className="font-medium tabular-nums">
          {t("at_points", { points: row.points })}
        </span>
      ),
      className: "wrap-anywhere whitespace-normal max-sm:px-1.5!",
      header: t("columns.points"),
    },
    {
      accessorKey: "action",
      cell: ({ row }) =>
        row.action === "suspend_temporary" && row.durationMinutes ? (
          <span>
            {t("suspend_for")}{" "}
            <SuspensionDuration minutes={row.durationMinutes} />
          </span>
        ) : (
          <span>{t("suspend_indefinitely")}</span>
        ),
      className: "wrap-anywhere whitespace-normal max-sm:px-1.5!",
      header: t("columns.action"),
    },
    {
      accessorKey: "enabled",
      cell: ({ row }) => (
        <Badge
          className="h-auto min-h-5 max-sm:rounded-md max-sm:px-1"
          variant={row.enabled ? "success" : "secondary"}
        >
          <span className="min-w-0 text-center wrap-anywhere whitespace-normal">
            {row.enabled ? t("enabled") : t("disabled")}
          </span>
        </Badge>
      ),
      className: "wrap-anywhere whitespace-normal max-sm:px-1.5! sm:w-28",
      header: t("columns.status"),
    },
  ];

  if (canEdit && thresholds.length > 0) {
    columns.push({
      align: "right",
      cell: ({ row }) => (
        <div
          aria-label={t("actions_label", { points: row.points })}
          className="flex items-center justify-end gap-1 max-sm:flex-col"
          role="group"
        >
          <IconAction
            onClick={() => {
              onOpenSheet({ mode: "edit", threshold: row });
            }}
            tooltip={t("edit")}
          >
            <PencilIcon aria-hidden="true" weight="duotone" />
          </IconAction>
          <IconAction
            onClick={() => {
              setDeleting(row);
            }}
            tooltip={t("delete.button")}
            variant="destructive"
          >
            <TrashIcon aria-hidden="true" weight="duotone" />
          </IconAction>
        </div>
      ),
      className: "w-14 max-sm:px-1! sm:w-24",
      header: "",
      id: "actions",
    });
  }

  return (
    <>
      <StaticDataTable<AdminWarningThreshold>
        className="max-sm:table-fixed"
        columns={columns}
        customNoResults={{
          description: t("empty_desc"),
          icon: <GaugeIcon aria-hidden weight="duotone" />,
          title: t("empty_title"),
        }}
        edges={thresholds}
        id="warning-thresholds-table"
        order={{ defaultOrder: { column: "points", order: "asc" } }}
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
          <WarningThresholdForm
            key={sheet.mode === "edit" ? sheet.threshold.id : "new"}
            onSave={onSave}
            onSaved={() => {
              onSheetOpenChange(false);
            }}
            threshold={sheet.mode === "edit" ? sheet.threshold : undefined}
          />
        </FormSheetContent>
      </Sheet>

      <ConfirmActionAlertDialog
        description={t("delete.desc")}
        icon={<TrashIcon aria-hidden weight="duotone" />}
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
            description: t("delete.success_desc", { points: deleting.points }),
          });
          onClose();
        }}
        open={openDeleting !== null}
        textSubmit={
          <>
            <TrashIcon aria-hidden="true" weight="duotone" />
            {t("delete.button")}
          </>
        }
        title={t("delete.title", { points: deleting?.points ?? 0 })}
      />
    </>
  );
};
