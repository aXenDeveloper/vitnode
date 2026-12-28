import { PencilIcon, WarningIcon } from "@phosphor-icons/react/ssr";
import { WARNING_LIMITS } from "@vitnode/api/lib/moderation/warnings";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";
import { Sheet } from "@/components/ui/sheet";
import { FormSheetContent } from "@/views/admin/views/core/shared/form-sheet-content";
import { IconAction } from "@/views/admin/views/core/shared/icon-action";
import { LimitedCreateButton } from "@/views/admin/views/core/shared/limited-create-button";
import { StaticDataTable } from "@/views/admin/views/core/shared/static-data-table";
import { resolveReasonText } from "@/views/moderation/report-reasons-query";
import { WarningDuration } from "@/views/moderation/warnings/warning-format";

import type { WarningReasonFormProps } from "./warning-reason-form";
import type {
  AdminWarningReason,
  AdminWarningThreshold,
} from "./warnings-admin-api";

const WarningReasonForm = React.lazy(
  async () => await import("./warning-reason-form"),
);

export type WarningReasonSheetState =
  | { mode: "create" }
  | { mode: "edit"; reason: AdminWarningReason };

export const CreateWarningReasonButton = ({
  count,
  onCreate,
}: {
  count: number;
  onCreate: () => void;
}) => {
  const t = useTranslations("admin.moderation.warning_reasons");

  return (
    <LimitedCreateButton
      count={count}
      limitText={t("limit", { max: WARNING_LIMITS.maxReasons })}
      max={WARNING_LIMITS.maxReasons}
      onCreate={onCreate}
    >
      {t("create")}
    </LimitedCreateButton>
  );
};

export const WarningReasonsContent = ({
  canEdit,
  onOpenSheet,
  onReorder,
  onSave,
  onSheetOpenChange,
  reasons,
  sheet,
  sheetOpen,
  thresholds,
}: {
  canEdit: boolean;
  onOpenSheet: (state: WarningReasonSheetState) => void;
  onReorder: (ids: number[]) => Promise<void>;
  onSave: WarningReasonFormProps["onSave"];
  onSheetOpenChange: (open: boolean) => void;
  reasons: AdminWarningReason[];
  sheet: WarningReasonSheetState;
  sheetOpen: boolean;
  thresholds: AdminWarningThreshold[];
}) => {
  const t = useTranslations("admin.moderation.warning_reasons");
  const locale = useLocale();

  return (
    <>
      <StaticDataTable<AdminWarningReason>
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
            accessorKey: "points",
            cell: ({ row }) => (
              <span className="tabular-nums">{row.points}</span>
            ),
            className: "w-24",
            header: t("columns.points"),
          },
          {
            accessorKey: "expiresAfterHours",
            cell: ({ row }) =>
              row.expiresAfterHours === null ? (
                <span className="text-muted-foreground text-sm">
                  {t("never")}
                </span>
              ) : (
                <WarningDuration hours={row.expiresAfterHours} />
              ),
            className: "w-32",
            header: t("columns.expires"),
          },
          {
            accessorKey: "enabled",
            cell: ({ row }) =>
              row.enabled ? (
                <Badge variant="success">{t("enabled")}</Badge>
              ) : (
                <Badge variant="secondary">{t("disabled")}</Badge>
              ),
            className: "w-28",
            header: t("columns.status"),
          },
          {
            align: "right",
            cell: ({ row }) => {
              const title = resolveReasonText(row.title, locale);

              return canEdit ? (
                <IconAction
                  aria-label={`${t("edit")}: ${title}`}
                  onClick={() => {
                    onOpenSheet({ mode: "edit", reason: row });
                  }}
                  tooltip={t("edit")}
                >
                  <PencilIcon aria-hidden="true" weight="duotone" />
                </IconAction>
              ) : null;
            },
            className: "w-16",
            header: "",
            id: "actions",
          },
        ]}
        customNoResults={{
          illustration: "warnings",
          description: t("empty_desc"),
          icon: <WarningIcon aria-hidden weight="duotone" />,
          title: t("empty_title"),
        }}
        edges={reasons}
        id="warning-reasons-table"
        order={{ defaultOrder: { column: "position", order: "asc" } }}
        reorderable={{
          disabled: !canEdit,
          getRowLabel: row => resolveReasonText(row.title, locale),
          onReorder,
        }}
      />

      <Sheet onOpenChange={onSheetOpenChange} open={sheetOpen}>
        <FormSheetContent
          description={sheet.mode === "edit" ? t("form.sheet_desc") : undefined}
          rows={5}
          title={
            sheet.mode === "edit"
              ? t("form.edit_title")
              : t("form.create_title")
          }
        >
          <WarningReasonForm
            key={sheet.mode === "edit" ? sheet.reason.id : "new"}
            onSave={onSave}
            onSaved={() => {
              onSheetOpenChange(false);
            }}
            reason={sheet.mode === "edit" ? sheet.reason : undefined}
            thresholds={thresholds}
          />
        </FormSheetContent>
      </Sheet>
    </>
  );
};
