import { WORD_FILTER_LIMITS } from "@vitnode/api/lib/moderation/spam/const";
import { FilterIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { DataTableNavigation } from "@/components/table/navigation";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { ContentDataTable } from "@/components/table/content";
import { DataTableNavigationProvider } from "@/components/table/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { useLastPresent } from "@/hooks/use-last-present";

import type { AdminWordFilter } from "./word-filter-api";
import type { WordFilterFormProps } from "./word-filter-form";

const WordFilterForm = React.lazy(
  async () => await import("./word-filter-form"),
);

export type WordFilterSheetState =
  | { filter: AdminWordFilter; mode: "edit" }
  | { mode: "create" };

export interface WordFilterContentProps {
  canManage: boolean;
  filters: AdminWordFilter[];
  onDelete: (id: number) => Promise<AdminMutationResult<true>>;
  onOpenSheet: (state: WordFilterSheetState) => void;
  onSave: WordFilterFormProps["onSave"];
  onSheetOpenChange: (open: boolean) => void;
  sheet: WordFilterSheetState;
  sheetOpen: boolean;
}

const STATIC_NAVIGATION: DataTableNavigation = {
  navigate: () => undefined,
  searchParams: new URLSearchParams(),
};

export const ACTION_TONE = {
  moderate: "warning",
  reject: "destructive",
  replace: "secondary",
} as const;

export const CreateWordFilterButton = ({
  count,
  onCreate,
}: {
  count: number;
  onCreate: () => void;
}) => {
  const t = useTranslations("admin.moderation.word_filter");
  const atLimit = count >= WORD_FILTER_LIMITS.maxFilters;

  return (
    <Button
      disabled={atLimit}
      disabledTooltip={
        atLimit ? t("limit", { max: WORD_FILTER_LIMITS.maxFilters }) : undefined
      }
      onClick={onCreate}
    >
      <PlusIcon aria-hidden="true" />
      {t("create")}
    </Button>
  );
};

const DeleteWordFilterDialog = ({
  filter: openFilter,
  onClose,
  onDelete,
}: {
  filter: AdminWordFilter | null;
  onClose: () => void;
  onDelete: WordFilterContentProps["onDelete"];
}) => {
  const t = useTranslations("admin.moderation.word_filter.delete");
  const filter = useLastPresent(openFilter);
  const pattern = filter?.pattern ?? "";

  return (
    <ConfirmActionAlertDialog
      description={t("desc")}
      icon={<Trash2Icon />}
      onOpenChange={open => {
        if (!open) onClose();
      }}
      onSubmit={async () => {
        if (!filter) return;
        const result = await onDelete(filter.id);
        if ("error" in result) {
          toast.error(t("error"), { description: t("error_desc") });

          return;
        }
        toast.success(t("success"), {
          description: t("success_desc", { pattern }),
        });
        onClose();
      }}
      open={openFilter !== null}
      textSubmit={t("confirm")}
      title={t("title", { pattern })}
    />
  );
};

export const WordFilterContent = ({
  canManage,
  filters,
  onDelete,
  onOpenSheet,
  onSave,
  onSheetOpenChange,
  sheet,
  sheetOpen,
}: WordFilterContentProps) => {
  const t = useTranslations("admin.moderation.word_filter");
  const [deleting, setDeleting] = React.useState<AdminWordFilter | null>(null);

  return (
    <>
      <DataTableNavigationProvider value={STATIC_NAVIGATION}>
        <ContentDataTable<AdminWordFilter>
          columns={[
            {
              accessorKey: "pattern",
              cell: ({ row }) => (
                <span className="flex min-w-0 flex-wrap items-center gap-2 whitespace-normal">
                  <span className="text-foreground font-mono text-sm break-all">
                    {row.pattern}
                  </span>
                  {row.enabled ? null : (
                    <Badge variant="outline">{t("disabled")}</Badge>
                  )}
                  {row.applyToProfiles ? (
                    <Badge variant="ghost">{t("profiles")}</Badge>
                  ) : null}
                </span>
              ),
              className: "min-w-48",
              header: t("columns.pattern"),
            },
            {
              accessorKey: "match",
              cell: ({ row }) => (
                <span className="text-sm">{t(`match.${row.match}`)}</span>
              ),
              className: "w-32",
              header: t("columns.match"),
            },
            {
              accessorKey: "action",
              cell: ({ row }) => (
                <Badge variant={ACTION_TONE[row.action]}>
                  {t(`action.${row.action}`)}
                </Badge>
              ),
              className: "w-40",
              header: t("columns.action"),
            },
            {
              accessorKey: "replacement",
              cell: ({ row }) =>
                row.action === "replace" ? (
                  <span className="font-mono text-sm break-all">
                    {row.replacement ?? t("mask_default")}
                  </span>
                ) : (
                  <span className="text-muted-foreground text-sm">-</span>
                ),
              className: "w-36",
              header: t("columns.replacement"),
            },
            {
              accessorKey: "hits",
              align: "right",
              cell: ({ row }) => (
                <span className="text-sm tabular-nums">{row.hits}</span>
              ),
              className: "w-20",
              header: t("columns.hits"),
            },
            {
              align: "right",
              cell: ({ row }) =>
                canManage ? (
                  <div
                    aria-label={t("actions.label", { pattern: row.pattern })}
                    className="flex justify-end gap-1"
                    role="group"
                  >
                    <TooltipWithContent text={t("actions.edit")}>
                      <Button
                        aria-label={`${t("actions.edit")}: ${row.pattern}`}
                        onClick={() => {
                          onOpenSheet({ filter: row, mode: "edit" });
                        }}
                        size="icon"
                        variant="ghost"
                      >
                        <PencilIcon aria-hidden="true" />
                      </Button>
                    </TooltipWithContent>
                    <TooltipWithContent text={t("actions.delete")}>
                      <Button
                        aria-label={`${t("actions.delete")}: ${row.pattern}`}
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
                ) : null,
              className: "w-24",
              header: "",
              id: "actions",
            },
          ]}
          customNoResults={{
            description: t("empty_desc"),
            icon: <FilterIcon />,
            title: t("empty"),
          }}
          edges={filters}
          id="word-filters-table"
          order={{ defaultOrder: { column: "id", order: "asc" } }}
        />
      </DataTableNavigationProvider>

      <Sheet onOpenChange={onSheetOpenChange} open={sheetOpen}>
        <SheetContent className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
          <SheetHeader className="border-b pe-14">
            <SheetTitle className="text-balance">
              {sheet.mode === "edit"
                ? t("form.edit_title")
                : t("form.create_title")}
            </SheetTitle>
            <SheetDescription className="leading-relaxed text-pretty">
              {t("form.sheet_desc")}
            </SheetDescription>
          </SheetHeader>
          <React.Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center">
                <Spinner size="xl" />
              </div>
            }
          >
            <WordFilterForm
              filter={sheet.mode === "edit" ? sheet.filter : undefined}
              key={sheet.mode === "edit" ? sheet.filter.id : "new"}
              onSave={onSave}
              onSaved={() => {
                onSheetOpenChange(false);
              }}
            />
          </React.Suspense>
        </SheetContent>
      </Sheet>

      <DeleteWordFilterDialog
        filter={deleting}
        onClose={() => {
          setDeleting(null);
        }}
        onDelete={onDelete}
      />
    </>
  );
};
