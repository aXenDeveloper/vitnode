import type { FilterAction } from "@vitnode/api/lib/moderation/spam/const";

import {
  ArrowsDownUpIcon,
  CaretDownIcon,
  DownloadIcon,
  FileJsIcon,
  FileXlsIcon,
  FunnelIcon,
  PlusIcon,
  ToggleLeftIcon,
  ToggleRightIcon,
  TrashIcon,
  UploadIcon,
} from "@phosphor-icons/react/ssr";
import {
  FILTER_ACTIONS,
  FILTER_MATCH,
  WORD_FILTER_LIMITS,
} from "@vitnode/api/lib/moderation/spam/const";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { ContentDataTable } from "@/components/table/content";
import { useDataTableSelection } from "@/components/table/selection";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useLastPresent } from "@/hooks/use-last-present";
import { FormSheetContent } from "@/views/admin/views/core/shared/form-sheet-content";
import { LimitedCreateButton } from "@/views/admin/views/core/shared/limited-create-button";

import type { AdminWordFilter, AdminWordFilterInput } from "./word-filter-api";
import type { WordFilterFormProps } from "./word-filter-form";

import { ACTION_ICON } from "./word-filter-action";
import { useWordFilterColumns } from "./word-filter-columns";
import { downloadWordFilters } from "./word-filter-io";

const WordFilterForm = React.lazy(
  async () => await import("./word-filter-form"),
);
const WordFilterImport = React.lazy(
  async () => await import("./word-filter-import"),
);

export type WordFilterSheetState =
  | { filter: AdminWordFilter; mode: "edit" }
  | { mode: "create" };

/** The writes the Word filter screen makes; each refreshes the list on success. */
export interface WordFilterActions {
  bulkDelete: (
    ids: number[],
  ) => Promise<AdminMutationResult<{ ids: number[] }>>;
  bulkUpdate: (body: {
    action?: FilterAction;
    enabled?: boolean;
    ids: number[];
  }) => Promise<AdminMutationResult<{ ids: number[] }>>;
  importFilters: (body: {
    filters: AdminWordFilterInput[];
    overwrite: boolean;
  }) => Promise<AdminMutationResult<{ created: number[]; updated: number[] }>>;
  save: WordFilterFormProps["onSave"];
}

const inputOf = (filter: AdminWordFilter): AdminWordFilterInput => ({
  action: filter.action,
  applyToProfiles: filter.applyToProfiles,
  enabled: filter.enabled,
  match: filter.match,
  pattern: filter.pattern,
  replacement: filter.replacement,
});

export const CreateWordFilterButton = ({
  count,
  onCreate,
}: {
  count: number;
  onCreate: () => void;
}) => {
  const t = useTranslations("admin.moderation.word_filter");

  return (
    <LimitedCreateButton
      count={count}
      limitText={t("limit", { max: WORD_FILTER_LIMITS.maxFilters })}
      max={WORD_FILTER_LIMITS.maxFilters}
      onCreate={onCreate}
    >
      {t("create")}
    </LimitedCreateButton>
  );
};

const EXPORT_FORMATS = [
  { format: "csv", icon: FileXlsIcon },
  { format: "json", icon: FileJsIcon },
] as const;

const ExportItems = ({ filters }: { filters: readonly AdminWordFilter[] }) => {
  const t = useTranslations("admin.moderation.word_filter.io");

  return EXPORT_FORMATS.map(({ format, icon: Icon }) => (
    <DropdownMenuItem
      disabled={filters.length === 0}
      key={format}
      onClick={() => {
        downloadWordFilters(filters, format);
        toast.success(t("exported"), {
          description: t("exported_desc", {
            count: filters.length,
            format: format.toUpperCase(),
          }),
        });
      }}
    >
      <Icon aria-hidden="true" weight="duotone" />
      {format.toUpperCase()}
    </DropdownMenuItem>
  ));
};

/** "Import / export" in the page heading. Export takes the rows the table shows. */
export const WordFilterIoMenu = ({
  canManage,
  shown,
  total,
  onImport,
}: {
  canManage: boolean;
  onImport: () => void;
  shown: readonly AdminWordFilter[];
  total: number;
}) => {
  const t = useTranslations("admin.moderation.word_filter.io");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>
        <ArrowsDownUpIcon aria-hidden="true" />
        {t("menu")}
        <CaretDownIcon aria-hidden="true" data-icon="inline-end" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        {canManage ? (
          <>
            <DropdownMenuItem onClick={onImport}>
              <UploadIcon aria-hidden="true" />
              {t("import")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            {shown.length === total
              ? t("export_all", { count: total })
              : t("export_shown", { count: shown.length })}
          </DropdownMenuLabel>
          <ExportItems filters={shown} />
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const BulkBar = ({
  actions,
  filters,
  onDelete,
}: {
  actions: WordFilterActions;
  filters: readonly AdminWordFilter[];
  onDelete: (filters: AdminWordFilter[], onDone: () => void) => void;
}) => {
  const t = useTranslations("admin.moderation.word_filter");
  const { clear, selected } = useDataTableSelection();
  const [busy, setBusy] = React.useState(false);
  const ids = selected.map(Number);
  const selectedIds = new Set(ids);
  const rows = filters.filter(filter => selectedIds.has(filter.id));

  const update = async (
    body: { action?: FilterAction; enabled?: boolean },
    title: string,
  ) => {
    setBusy(true);
    const result = await actions.bulkUpdate({ ...body, ids }).finally(() => {
      setBusy(false);
    });
    if ("error" in result) {
      toast.error(t("bulk.error"), { description: t("bulk.error_desc") });

      return;
    }
    toast.success(title, {
      description: t("bulk.updated_desc", { count: result.data.ids.length }),
    });
    clear();
  };

  return (
    <>
      <Button
        disabled={busy}
        onClick={() => {
          void update({ enabled: true }, t("bulk.turned_on"));
        }}
        size="sm"
        variant="ghost"
      >
        <ToggleRightIcon aria-hidden="true" weight="duotone" />
        {t("actions.turn_on")}
      </Button>
      <Button
        disabled={busy}
        onClick={() => {
          void update({ enabled: false }, t("bulk.turned_off"));
        }}
        size="sm"
        variant="ghost"
      >
        <ToggleLeftIcon aria-hidden="true" weight="duotone" />
        {t("actions.turn_off")}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={busy}
          render={<Button size="sm" variant="ghost" />}
        >
          <FunnelIcon aria-hidden="true" weight="duotone" />
          {t("columns.action")}
          <CaretDownIcon aria-hidden="true" data-icon="inline-end" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" side="top">
          {FILTER_ACTIONS.map(action => {
            const Icon = ACTION_ICON[action];

            return (
              <DropdownMenuItem
                key={action}
                onClick={() => {
                  void update({ action }, t(`bulk.action_set.${action}`));
                }}
              >
                <Icon aria-hidden="true" weight="duotone" />
                {t(`action.${action}`)}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button size="sm" variant="ghost" />}>
          <DownloadIcon aria-hidden="true" />
          {t("io.export")}
          <CaretDownIcon aria-hidden="true" data-icon="inline-end" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" side="top">
          <ExportItems filters={rows} />
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        disabled={busy}
        onClick={() => {
          onDelete(rows, clear);
        }}
        size="sm"
        variant="destructive"
      >
        <TrashIcon aria-hidden="true" weight="duotone" />
        {t("bulk.delete")}
      </Button>
    </>
  );
};

const DeleteWordFiltersDialog = ({
  actions,
  deleting: openDeleting,
  onClose,
}: {
  actions: WordFilterActions;
  deleting: null | { filters: AdminWordFilter[]; onDone?: () => void };
  onClose: () => void;
}) => {
  const t = useTranslations("admin.moderation.word_filter");
  const deleting = useLastPresent(openDeleting);
  const filters = deleting?.filters ?? [];
  const single = filters.length === 1 ? filters[0] : null;

  return (
    <ConfirmActionAlertDialog
      description={t("delete.desc")}
      icon={<TrashIcon aria-hidden weight="duotone" />}
      onOpenChange={open => {
        if (!open) onClose();
      }}
      onSubmit={async () => {
        if (filters.length === 0) return;
        const result = await actions.bulkDelete(filters.map(f => f.id));
        if ("error" in result) {
          toast.error(t("delete.error"), {
            description: t("delete.error_desc"),
          });

          return;
        }
        toast.success(single ? t("delete.success") : t("bulk.deleted"), {
          description: single
            ? t("delete.success_desc", { pattern: single.pattern })
            : t("bulk.deleted_desc", { count: result.data.ids.length }),
        });
        deleting?.onDone?.();
        onClose();
      }}
      open={openDeleting !== null}
      textSubmit={
        single
          ? t("delete.confirm")
          : t("bulk.delete_confirm", { count: filters.length })
      }
      title={
        single
          ? t("delete.title", { pattern: single.pattern })
          : t("bulk.delete_title", { count: filters.length })
      }
    />
  );
};

export interface WordFilterContentProps {
  actions: WordFilterActions;
  canManage: boolean;
  /** Every filter, for selection lookups and the import's duplicate check. */
  filters: readonly AdminWordFilter[];
  importOpen: boolean;
  onImportOpenChange: (open: boolean) => void;
  onOpenSheet: (state: WordFilterSheetState) => void;
  onSheetOpenChange: (open: boolean) => void;
  /** The rows the URL's search, facets and sort leave, in order. */
  rows: AdminWordFilter[];
  sheet: WordFilterSheetState;
  sheetOpen: boolean;
}

/**
 * The Word filter table: search and Action / Match / Status facets, an on/off
 * switch per row, a row menu, row selection with bulk actions, plus the edit
 * sheet, delete confirmation and import dialog it opens. Render inside the
 * page's `DataTableNavigationProvider`.
 */
export const WordFilterContent = ({
  actions,
  canManage,
  filters,
  importOpen,
  onImportOpenChange,
  onOpenSheet,
  onSheetOpenChange,
  rows,
  sheet,
  sheetOpen,
}: WordFilterContentProps) => {
  const t = useTranslations("admin.moderation.word_filter");
  const [deleting, setDeleting] = React.useState<null | {
    filters: AdminWordFilter[];
    onDone?: () => void;
  }>(null);

  const toggle = async (filter: AdminWordFilter, enabled: boolean) => {
    const result = await actions.bulkUpdate({ enabled, ids: [filter.id] });
    if ("error" in result) {
      toast.error(t("bulk.error"), { description: t("bulk.error_desc") });

      return false;
    }
    toast.success(enabled ? t("toggled.on") : t("toggled.off"), {
      description: t(enabled ? "toggled.on_desc" : "toggled.off_desc", {
        pattern: filter.pattern,
      }),
    });

    return true;
  };

  const columns = useWordFilterColumns({
    canManage,
    onDelete: filter => {
      setDeleting({ filters: [filter] });
    },
    onEdit: filter => {
      onOpenSheet({ filter, mode: "edit" });
    },
    onToggle: toggle,
  });

  return (
    <>
      <ContentDataTable<AdminWordFilter>
        bulkActions={
          canManage ? (
            <BulkBar
              actions={actions}
              filters={filters}
              onDelete={(selected, onDone) => {
                setDeleting({ filters: selected, onDone });
              }}
            />
          ) : undefined
        }
        columns={columns}
        customNoResults={
          filters.length === 0
            ? {
                illustration: "tags",
                description: t("empty_desc"),
                footer: canManage ? (
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button
                      onClick={() => {
                        onImportOpenChange(true);
                      }}
                      variant="outline"
                    >
                      <UploadIcon aria-hidden="true" />
                      {t("io.import")}
                    </Button>
                    <Button
                      onClick={() => {
                        onOpenSheet({ mode: "create" });
                      }}
                    >
                      <PlusIcon aria-hidden="true" />
                      {t("create")}
                    </Button>
                  </div>
                ) : undefined,
                icon: <FunnelIcon aria-hidden weight="duotone" />,
                title: t("empty"),
              }
            : undefined
        }
        edges={rows}
        filters={[
          {
            id: "action",
            label: t("columns.action"),
            options: FILTER_ACTIONS.map(value => ({
              label: t(`action.${value}`),
              value,
            })),
          },
          {
            id: "match",
            label: t("columns.match"),
            options: FILTER_MATCH.map(value => ({
              label: t(`match.${value}`),
              value,
            })),
          },
          {
            id: "status",
            label: t("columns.status"),
            options: [
              { label: t("status.on"), value: "on" },
              { label: t("status.off"), value: "off" },
            ],
          },
        ]}
        id="word-filters-table"
        order={{
          columns: ["pattern", "hits"],
          defaultOrder: { column: "id", order: "asc" },
        }}
        search
        searchPlaceholder={t("search")}
      />

      <Sheet onOpenChange={onSheetOpenChange} open={sheetOpen}>
        <FormSheetContent
          className="data-[side=right]:sm:max-w-md"
          description={t("form.sheet_desc")}
          rows={5}
          title={
            sheet.mode === "edit"
              ? t("form.edit_title")
              : t("form.create_title")
          }
        >
          <WordFilterForm
            filter={sheet.mode === "edit" ? sheet.filter : undefined}
            key={sheet.mode === "edit" ? sheet.filter.id : "new"}
            onSave={actions.save}
            onSaved={() => {
              onSheetOpenChange(false);
            }}
          />
        </FormSheetContent>
      </Sheet>

      <Dialog onOpenChange={onImportOpenChange} open={importOpen}>
        <DialogContent className="sm:max-w-2xl">
          <React.Suspense
            fallback={
              <div className="flex flex-col gap-4">
                <Skeleton className="h-6 w-40" />
                <Skeleton className="h-28 w-full" />
                <Skeleton className="h-9 w-32" />
              </div>
            }
          >
            <WordFilterImport
              filters={filters}
              onClose={() => {
                onImportOpenChange(false);
              }}
              onImport={actions.importFilters}
              onUndo={async ({ created, previous }) => {
                const removed =
                  created.length > 0 ? await actions.bulkDelete(created) : null;
                if (removed && "error" in removed) return false;
                if (previous.length === 0) return true;
                const restored = await actions.importFilters({
                  filters: previous.map(inputOf),
                  overwrite: true,
                });

                return !("error" in restored);
              }}
            />
          </React.Suspense>
        </DialogContent>
      </Dialog>

      <DeleteWordFiltersDialog
        actions={actions}
        deleting={deleting}
        onClose={() => {
          setDeleting(null);
        }}
      />
    </>
  );
};
