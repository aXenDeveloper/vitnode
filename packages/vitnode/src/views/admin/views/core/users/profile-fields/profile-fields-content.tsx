import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  IdentificationCardIcon,
  PencilIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import {
  isProfileNameKey,
  PROFILE_FIELD_TYPES,
  type ProfileFieldCategory,
  type ProfileNameKey,
} from "@vitnode/api/lib/profile-fields/contract";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import type { DataTableNavigation } from "@/components/table/navigation";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";
import type { AdminRoleSearch } from "@/views/admin/views/core/users/roles/roles-query";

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
import { Skeleton } from "@/components/ui/skeleton";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { useLastPresent } from "@/hooks/use-last-present";
import { FormFieldsPendingSkeleton } from "@/tanstack/pending/shapes";
import { ProfileFieldAudienceBadge } from "@/views/profile-fields/profile-field-audience-badge";
import { resolveProfileFieldText } from "@/views/profile-fields/profile-fields-query";

import type { ProfileFieldEditorSave } from "./profile-field-editor";
import type {
  deleteAdminProfileCategory,
  moveAdminProfileName,
  saveAdminProfileCategory,
} from "./profile-fields-mutations";
import type {
  AdminProfileField,
  AdminProfileFieldsView,
} from "./profile-fields-query";

import {
  prepareNameSheet,
  ProfileCategorySheet,
  ProfileNameSheet,
} from "./profile-category-drawer";
import { ProfileCategoryList } from "./profile-category-list";
import { ProfileFieldDeleteDialog } from "./profile-field-delete-dialog";

const ProfileFieldEditor = React.lazy(
  async () => await import("./profile-field-editor"),
);

export interface ProfileFieldsContentProps {
  categories: ProfileFieldCategory[];
  fields: AdminProfileField[];
  onArchive: (id: number) => Promise<AdminMutationResult<true>>;
  onDelete: (
    id: number,
    confirmKey: string,
  ) => Promise<AdminMutationResult<{ answers: number }>>;
  onDeleteCategory: typeof deleteAdminProfileCategory;
  onMoveName: typeof moveAdminProfileName;
  onReorder: (ids: number[], categoryId?: number) => Promise<void>;
  onRestore: (id: number) => Promise<AdminMutationResult<true>>;
  onSave: ProfileFieldEditorSave;
  onSaveCategory: typeof saveAdminProfileCategory;
  permissions: { canDelete: boolean; canManage: boolean };
  searchRoles: AdminRoleSearch;
  total: number;
  view: AdminProfileFieldsView;
}

export type ProfileFieldEditorState =
  | { category?: ProfileFieldCategory; mode: "category" }
  | { categoryId: number; mode: "create" }
  | { field: AdminProfileField; mode: "edit" };

const STATIC_NAVIGATION: DataTableNavigation = {
  navigate: () => undefined,
  searchParams: new URLSearchParams(),
};

const ProfileFieldRowActions = ({
  busy,
  label,
  onDelete,
  onEdit,
  onToggleArchive,
  permissions,
  row,
}: {
  busy: boolean;
  label: string;
  onDelete: (field: AdminProfileField) => void;
  onEdit: (field: AdminProfileField, name: null | ProfileNameKey) => void;
  onToggleArchive: (field: AdminProfileField) => Promise<void>;
  permissions: { canDelete: boolean; canManage: boolean };
  row: AdminProfileField;
}) => {
  const t = useTranslations("admin.profile_fields");
  const name = isProfileNameKey(row.key) ? row.key : null;
  const archived = row.status === "archived";
  const showEdit = permissions.canManage && !archived;
  const showArchive = permissions.canManage && !name;
  const showDelete = permissions.canDelete && !name && archived;
  const archiveLabel = archived ? t("actions.restore") : t("actions.archive");
  const prepareName = name ? prepareNameSheet : undefined;

  return (
    <div
      aria-label={t("actions.label", { field: label })}
      className="flex justify-end gap-1"
      role="group"
    >
      {showEdit ? (
        <TooltipWithContent text={t("actions.edit")}>
          <Button
            aria-label={`${t("actions.edit")}: ${label}`}
            onClick={() => onEdit(row, name)}
            onFocus={prepareName}
            onPointerDown={prepareName}
            size="icon"
            variant="ghost"
          >
            <PencilIcon aria-hidden weight="duotone" />
          </Button>
        </TooltipWithContent>
      ) : null}
      {showArchive ? (
        <TooltipWithContent text={archiveLabel}>
          <Button
            aria-label={`${archiveLabel}: ${label}`}
            isLoading={busy}
            onClick={async () => {
              await onToggleArchive(row);
            }}
            size="icon"
            variant="ghost"
          >
            {archived ? (
              <ArrowCounterClockwiseIcon aria-hidden weight="duotone" />
            ) : (
              <ArchiveIcon aria-hidden weight="duotone" />
            )}
          </Button>
        </TooltipWithContent>
      ) : null}
      {showDelete ? (
        <TooltipWithContent text={t("actions.delete")}>
          <Button
            aria-label={`${t("actions.delete")}: ${label}`}
            onClick={() => onDelete(row)}
            size="icon"
            variant="destructive"
          >
            <TrashIcon aria-hidden weight="duotone" />
          </Button>
        </TooltipWithContent>
      ) : null}
    </div>
  );
};

const ProfileFieldsCategoryTable = ({
  busyId,
  categoryId,
  items,
  labelOf,
  onDelete,
  onEdit,
  onReorder,
  onToggleArchive,
  permissions,
  view,
}: {
  busyId: null | number;
  categoryId: number;
  items: AdminProfileField[];
  labelOf: (field: AdminProfileField) => string;
  onDelete: (field: AdminProfileField) => void;
  onEdit: (field: AdminProfileField, name: null | ProfileNameKey) => void;
  onReorder: (ids: number[], categoryId?: number) => Promise<void>;
  onToggleArchive: (field: AdminProfileField) => Promise<void>;
  permissions: { canDelete: boolean; canManage: boolean };
  view: AdminProfileFieldsView;
}) => {
  const t = useTranslations("admin.profile_fields");
  const tType = useTranslations("admin.profile_fields.types");
  const locale = useLocale();

  return (
    <ContentDataTable<AdminProfileField>
      columns={[
        {
          accessorKey: "label",
          cell: ({ row }) => (
            <span className="flex min-w-0 flex-col gap-0.5 whitespace-normal">
              <span className="flex flex-wrap items-center gap-2 font-medium text-pretty">
                {labelOf(row)}
                {isProfileNameKey(row.key) ? (
                  <Badge variant="outline">{t("built_in.badge")}</Badge>
                ) : null}
                {row.required ? (
                  <Badge variant="outline">{t("required")}</Badge>
                ) : null}
              </span>
              <code className="text-muted-foreground text-xs">{row.key}</code>
            </span>
          ),
          className: "min-w-48",
          header: t("columns.field"),
        },
        {
          accessorKey: "type",
          cell: ({ row }) => <span className="text-sm">{tType(row.type)}</span>,
          className: "w-36",
          header: t("columns.type"),
        },
        {
          accessorKey: "audience",
          cell: ({ row }) =>
            isProfileNameKey(row.key) ? (
              <span className="text-sm">{t("built_in.visibility")}</span>
            ) : (
              <ProfileFieldAudienceBadge audience={row.audience} />
            ),
          className: "w-40",
          header: t("columns.audience"),
        },
        {
          accessorKey: "status",
          cell: ({ row }) => (
            <Badge
              variant={
                row.status === "active"
                  ? "success"
                  : row.status === "disabled"
                    ? "warning"
                    : "secondary"
              }
            >
              {t(`status.${row.status}`)}
            </Badge>
          ),
          className: "w-28",
          header: t("columns.status"),
        },
        {
          accessorKey: "answers",
          cell: ({ row }) => (
            <span className="text-sm tabular-nums">
              {isProfileNameKey(row.key)
                ? "—"
                : row.answers.toLocaleString(locale)}
            </span>
          ),
          className: "w-24",
          header: t("columns.answers"),
        },
        {
          align: "right",
          cell: ({ row }) => (
            <ProfileFieldRowActions
              busy={busyId === row.id}
              label={labelOf(row)}
              onDelete={onDelete}
              onEdit={onEdit}
              onToggleArchive={onToggleArchive}
              permissions={permissions}
              row={row}
            />
          ),
          className: "w-32",
          header: "",
          id: "actions",
        },
      ]}
      customNoResults={{
        description:
          view === "archived" ? t("empty_archived_desc") : t("empty_desc"),
        icon: <IdentificationCardIcon aria-hidden weight="duotone" />,
        title: view === "archived" ? t("empty_archived") : t("empty"),
      }}
      edges={items}
      id={`profile-fields-table-${categoryId}`}
      order={{ defaultOrder: { column: "position", order: "asc" } }}
      reorderable={{
        disabled: !permissions.canManage || view === "archived",
        getRowLabel: labelOf,
        onReorder: async ids => await onReorder(ids, categoryId),
      }}
    />
  );
};

/**
 * The definitions table: label and key, type, audience, status and how many
 * members answered, reorderable by drag or keyboard, with edit, archive,
 * restore and delete actions. The editor dialog loads on first open.
 */
export const ProfileFieldsContent = ({
  onMoveName,
  categories,
  total,
  onSaveCategory,
  onDeleteCategory,
  editor,
  fields,
  onArchive,
  onDelete,
  onEditorChange,
  onReorder,
  onRestore,
  onSave,
  permissions,
  searchRoles,
  view,
}: ProfileFieldsContentProps & {
  editor: null | ProfileFieldEditorState;
  onEditorChange: (state: null | ProfileFieldEditorState) => void;
}) => {
  const t = useTranslations("admin.profile_fields");
  const locale = useLocale();
  const [nameEditor, setNameEditor] = React.useState<null | {
    categoryId: number;
    key: ProfileNameKey;
  }>(null);
  const lastNameEditor = useLastPresent(nameEditor);
  const [deleting, setDeleting] = React.useState<AdminProfileField | null>(
    null,
  );
  const [busyId, setBusyId] = React.useState<null | number>(null);
  // Kept while the dialog animates closed, so its content doesn't blank out.
  const categoryEditor = editor?.mode === "category" ? editor : null;
  const lastCategory = useLastPresent(categoryEditor);
  const fieldEditor = editor?.mode === "category" ? null : editor;
  const shown = useLastPresent(fieldEditor);
  const labelOf = (field: AdminProfileField) =>
    isProfileNameKey(field.key)
      ? t(`built_in.${field.key}`)
      : resolveProfileFieldText(field.label, locale) || field.key;
  const toggleArchive = async (field: AdminProfileField) => {
    setBusyId(field.id);
    const archiving = field.status !== "archived";
    const result = await (archiving ? onArchive : onRestore)(field.id);
    setBusyId(null);
    if ("error" in result) {
      toast.error(t("status_error"), { description: t("status_error_desc") });

      return;
    }
    toast.success(archiving ? t("archived") : t("restored"), {
      description: archiving
        ? t("archived_desc", { field: labelOf(field) })
        : t("restored_desc", { field: labelOf(field) }),
    });
  };
  const editField = (field: AdminProfileField, name: null | ProfileNameKey) => {
    if (name) {
      setNameEditor({ categoryId: field.categoryId, key: name });
    } else {
      onEditorChange({ field, mode: "edit" });
    }
  };

  return (
    <>
      <DataTableNavigationProvider value={STATIC_NAVIGATION}>
        <ProfileCategoryList
          categories={categories}
          fields={fields}
          onDelete={onDeleteCategory}
          onEdit={onEditorChange}
          onReorder={onReorder}
          permissions={permissions}
          renderFields={(items, categoryId) => (
            <ProfileFieldsCategoryTable
              busyId={busyId}
              categoryId={categoryId}
              items={items}
              labelOf={labelOf}
              onDelete={setDeleting}
              onEdit={editField}
              onReorder={onReorder}
              onToggleArchive={toggleArchive}
              permissions={permissions}
              view={view}
            />
          )}
          total={total}
          view={view}
        />
      </DataTableNavigationProvider>

      {lastNameEditor ? (
        <ProfileNameSheet
          categories={categories}
          field={lastNameEditor}
          onClose={() => setNameEditor(null)}
          onSave={onMoveName}
          open={nameEditor !== null}
        />
      ) : null}
      {lastCategory ? (
        <ProfileCategorySheet
          category={lastCategory.category}
          onClose={() => onEditorChange(null)}
          onSave={onSaveCategory}
          open={categoryEditor !== null}
        />
      ) : null}
      <Dialog
        onOpenChange={open => {
          if (!open) onEditorChange(null);
        }}
        open={fieldEditor !== null}
      >
        <DialogContent className="flex h-184 max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:max-h-[calc(100dvh-3rem)] sm:w-[calc(100%-3rem)] sm:max-w-216">
          <DialogHeader className="shrink-0 border-b px-4 py-5 pe-14 sm:ps-6">
            <DialogTitle className="text-lg tracking-tight text-balance">
              {shown?.mode === "edit"
                ? t("form.edit_title")
                : t("form.create_title")}
            </DialogTitle>
            <DialogDescription className="sr-only">
              {t("form.dialog_desc")}
            </DialogDescription>
          </DialogHeader>
          <React.Suspense
            fallback={
              <div className="grid min-h-0 flex-1 overflow-hidden md:grid-cols-[14rem_minmax(0,1fr)]">
                <div className="bg-muted/35 text-foreground border-b px-2 py-4 sm:px-4 md:border-e md:border-b-0">
                  <Skeleton className="mb-3 h-5 w-16" />
                  <div className="grid grid-cols-2 gap-1 md:grid-cols-1">
                    {PROFILE_FIELD_TYPES.map(type => (
                      <Skeleton className="h-11 rounded-xl" key={type} />
                    ))}
                  </div>
                </div>
                <FormFieldsPendingSkeleton className="p-6" rows={5} />
              </div>
            }
          >
            {shown ? (
              <ProfileFieldEditor
                categories={categories}
                categoryId={
                  shown.mode === "edit"
                    ? shown.field.categoryId
                    : shown.categoryId
                }
                field={shown.mode === "edit" ? shown.field : undefined}
                key={shown.mode === "edit" ? shown.field.id : "new"}
                onSave={onSave}
                onSaved={() => {
                  onEditorChange(null);
                }}
                searchRoles={searchRoles}
              />
            ) : null}
          </React.Suspense>
        </DialogContent>
      </Dialog>

      <ProfileFieldDeleteDialog
        field={deleting}
        onClose={() => {
          setDeleting(null);
        }}
        onDelete={onDelete}
      />
    </>
  );
};
