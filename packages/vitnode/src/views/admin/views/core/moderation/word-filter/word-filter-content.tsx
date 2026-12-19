import type { FilterAction } from "@vitnode/api/lib/moderation/spam/const";

import {
  ArrowsDownUpIcon,
  CaretDownIcon,
  DotsThreeOutlineIcon,
  DownloadIcon,
  FileJsIcon,
  FileXlsIcon,
  FunnelIcon,
  PencilIcon,
  PlusIcon,
  ToggleLeftIcon,
  ToggleRightIcon,
  TrashIcon,
  UploadIcon,
  UserIcon,
} from "@phosphor-icons/react/ssr";
import {
  FILTER_ACTIONS,
  FILTER_MATCH,
  WORD_FILTER_LIMITS,
} from "@vitnode/api/lib/moderation/spam/const";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { ColumnDef } from "@/components/table/data-table-content";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { ContentDataTable } from "@/components/table/content";
import { useDataTableSelection } from "@/components/table/selection";
import { Badge } from "@/components/ui/badge";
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { useLastPresent } from "@/hooks/use-last-present";

import type { AdminWordFilter, AdminWordFilterInput } from "./word-filter-api";
import type { WordFilterFormProps } from "./word-filter-form";

import { ACTION_ICON, ACTION_TONE } from "./word-filter-action";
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
  const atLimit = count >= WORD_FILTER_LIMITS.maxFilters;

  return (
    <Button
      disabled={atLimit}
      disabledTooltip={
        atLimit ? t("limit", { max: WORD_FILTER_LIMITS.maxFilters }) : undefined
      }
      onClick={onCreate}
    >
      <PlusIcon aria-hidden="true" weight="duotone" />
      {t("create")}
    </Button>
  );
};

const useExportFilters = () => {
  const t = useTranslations("admin.moderation.word_filter.io");

  return (filters: readonly AdminWordFilter[], format: "csv" | "json") => {
    downloadWordFilters(filters, format);
    toast.success(t("exported"), {
      description: t("exported_desc", {
        count: filters.length,
        format: format.toUpperCase(),
      }),
    });
  };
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
  const exportFilters = useExportFilters();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>
        <ArrowsDownUpIcon aria-hidden="true" weight="duotone" />
        {t("menu")}
        <CaretDownIcon
          aria-hidden="true"
          data-icon="inline-end"
          weight="duotone"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        {canManage ? (
          <>
            <DropdownMenuItem onClick={onImport}>
              <UploadIcon aria-hidden="true" weight="duotone" />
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
          <DropdownMenuItem
            disabled={shown.length === 0}
            onClick={() => {
              exportFilters(shown, "csv");
            }}
          >
            <FileXlsIcon aria-hidden="true" weight="duotone" />
            CSV
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={shown.length === 0}
            onClick={() => {
              exportFilters(shown, "json");
            }}
          >
            <FileJsIcon aria-hidden="true" weight="duotone" />
            JSON
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

/** On/off in the row: flips at once, settles when the list refreshes. */
const EnabledSwitch = ({
  disabled,
  filter,
  onToggle,
}: {
  disabled: boolean;
  filter: AdminWordFilter;
  onToggle: (filter: AdminWordFilter, enabled: boolean) => Promise<boolean>;
}) => {
  const t = useTranslations("admin.moderation.word_filter");
  const [pending, setPending] = React.useState<boolean | null>(null);
  const [seen, setSeen] = React.useState(filter.enabled);
  if (seen !== filter.enabled) {
    setSeen(filter.enabled);
    setPending(null);
  }

  return (
    <Switch
      aria-label={t("actions.enabled_label", { pattern: filter.pattern })}
      checked={pending ?? filter.enabled}
      disabled={disabled}
      onCheckedChange={async enabled => {
        setPending(enabled);
        if (!(await onToggle(filter, enabled))) setPending(null);
      }}
    />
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
  const exportFilters = useExportFilters();
  const [busy, setBusy] = React.useState(false);
  const ids = selected.map(Number);
  const selectedIds = new Set(ids);
  const rows = filters.filter(filter => selectedIds.has(filter.id));

  const update = async (
    body: { action?: FilterAction; enabled?: boolean },
    title: string,
  ) => {
    setBusy(true);
    const result = await actions.bulkUpdate({ ...body, ids });
    setBusy(false);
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
          {t("columns.action")}
          <CaretDownIcon
            aria-hidden="true"
            data-icon="inline-end"
            weight="duotone"
          />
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
          <DownloadIcon aria-hidden="true" weight="duotone" />
          {t("io.export")}
          <CaretDownIcon
            aria-hidden="true"
            data-icon="inline-end"
            weight="duotone"
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" side="top">
          <DropdownMenuItem
            onClick={() => {
              exportFilters(rows, "csv");
            }}
          >
            <FileXlsIcon aria-hidden="true" weight="duotone" />
            CSV
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              exportFilters(rows, "json");
            }}
          >
            <FileJsIcon aria-hidden="true" weight="duotone" />
            JSON
          </DropdownMenuItem>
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
        {t("actions.delete")}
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

  const columns: ColumnDef<AdminWordFilter>[] = [
    {
      accessorKey: "pattern",
      header: t("columns.pattern"),
      className: "min-w-48",
      cell: ({ row }) => {
        const content = (
          <span className="flex min-w-0 flex-col gap-0.5 whitespace-normal">
            <span className="flex min-w-0 items-center gap-2">
              <span
                className={cn(
                  "font-mono text-sm break-all underline-offset-4",
                  canManage && "group-hover/pattern:underline",
                  row.enabled
                    ? "text-foreground"
                    : "text-muted-foreground line-through decoration-1",
                )}
              >
                {row.pattern}
              </span>
              {row.applyToProfiles ? (
                <TooltipWithContent text={t("profiles")}>
                  <UserIcon
                    aria-label={t("profiles")}
                    className="text-muted-foreground size-3.5 shrink-0"
                    weight="duotone"
                  />
                </TooltipWithContent>
              ) : null}
            </span>
            {row.action === "replace" ? (
              <span className="text-muted-foreground font-mono text-xs break-all">
                → {row.replacement ?? t("mask_default")}
              </span>
            ) : null}
          </span>
        );

        return canManage ? (
          <button
            aria-label={`${t("actions.edit")}: ${row.pattern}`}
            className="group/pattern focus-visible:ring-ring/50 rounded-sm text-start outline-none focus-visible:ring-3"
            onClick={() => {
              onOpenSheet({ filter: row, mode: "edit" });
            }}
            type="button"
          >
            {content}
          </button>
        ) : (
          content
        );
      },
    },
    {
      accessorKey: "action",
      header: t("columns.action"),
      className: "w-48",
      cell: ({ row }) => {
        const Icon = ACTION_ICON[row.action];

        return (
          <Badge variant={row.enabled ? ACTION_TONE[row.action] : "outline"}>
            <Icon
              aria-hidden="true"
              data-icon="inline-start"
              weight="duotone"
            />
            {t(`action.${row.action}`)}
          </Badge>
        );
      },
    },
    {
      accessorKey: "match",
      header: t("columns.match"),
      className: "w-36",
      cell: ({ row }) => (
        <span className="text-muted-foreground text-sm">
          {t(`match.${row.match}`)}
        </span>
      ),
    },
    {
      accessorKey: "hits",
      align: "right",
      header: t("columns.hits"),
      className: "w-24",
      cell: ({ row }) => (
        <span className="text-sm tabular-nums">{row.hits}</span>
      ),
    },
    {
      accessorKey: "enabled",
      align: "center",
      header: t("columns.enabled"),
      className: "w-16",
      cell: ({ row }) => (
        <EnabledSwitch disabled={!canManage} filter={row} onToggle={toggle} />
      ),
    },
    ...(canManage
      ? [
          {
            id: "actions",
            align: "right",
            header: "",
            className: "w-14",
            cell: ({ row }) => (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      aria-label={t("actions.label", { pattern: row.pattern })}
                      size="icon"
                      variant="ghost"
                    />
                  }
                >
                  <DotsThreeOutlineIcon aria-hidden="true" weight="duotone" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onClick={() => {
                      onOpenSheet({ filter: row, mode: "edit" });
                    }}
                  >
                    <PencilIcon aria-hidden="true" weight="duotone" />
                    {t("actions.edit")}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => {
                      setDeleting({ filters: [row] });
                    }}
                    variant="destructive"
                  >
                    <TrashIcon aria-hidden="true" weight="duotone" />
                    {t("actions.delete")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ),
          } satisfies ColumnDef<AdminWordFilter>,
        ]
      : []),
  ];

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
                description: t("empty_desc"),
                footer: canManage ? (
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button
                      onClick={() => {
                        onImportOpenChange(true);
                      }}
                      variant="outline"
                    >
                      <UploadIcon aria-hidden="true" weight="duotone" />
                      {t("io.import")}
                    </Button>
                    <Button
                      onClick={() => {
                        onOpenSheet({ mode: "create" });
                      }}
                    >
                      <PlusIcon aria-hidden="true" weight="duotone" />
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
        <SheetContent className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md">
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
              onSave={actions.save}
              onSaved={() => {
                onSheetOpenChange(false);
              }}
            />
          </React.Suspense>
        </SheetContent>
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
                for (const filter of previous) {
                  const restored = await actions.save({
                    id: filter.id,
                    values: inputOf(filter),
                  });
                  if ("error" in restored) return false;
                }

                return true;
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
