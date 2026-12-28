import type { ProfileFieldCategory } from "@vitnode/api/lib/profile-fields/contract";

import {
  CaretRightIcon,
  FolderIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { PROFILE_FIELD_LIMITS } from "@vitnode/api/lib/profile-fields/contract";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { useRowOrderDataTable } from "@/components/table/row-order";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { resolveProfileFieldText } from "@/views/profile-fields/profile-fields-query";

import type {
  ProfileFieldEditorState,
  ProfileFieldsContentProps,
} from "./profile-fields-content";
import type { AdminProfileField } from "./profile-fields-query";

import { prepareCategorySheet } from "./profile-category-drawer";

const SortableCategories = React.lazy(async () => ({
  default: (await import("@/components/table/sortable-list"))
    .default<ProfileFieldCategory>,
}));
const itemClassName = "bg-card text-card-foreground min-w-0 rounded-xl border";

/** An ordered parent list. Each child table has its own drag context and saves only its siblings. */
export const ProfileCategoryList = ({
  categories,
  fields,
  total,
  permissions,
  onDelete,
  onEdit,
  onReorder,
  renderFields,
  view,
}: Pick<
  ProfileFieldsContentProps,
  "categories" | "fields" | "onReorder" | "permissions" | "total" | "view"
> & {
  onDelete: ProfileFieldsContentProps["onDeleteCategory"];
  onEdit: (state: ProfileFieldEditorState) => void;
  renderFields: (
    items: AdminProfileField[],
    categoryId: number,
  ) => React.ReactNode;
}) => {
  const t = useTranslations("admin.profile_fields");
  const locale = useLocale();
  const archived = view === "archived";
  const byCategory = Map.groupBy(fields, field => field.categoryId);
  const { rows, reorder } = useRowOrderDataTable({
    edges: categories,
    onReorder: async ids => await onReorder(ids),
  });
  const visible = archived ? rows.filter(row => byCategory.has(row.id)) : rows;
  const labelOf = (category: ProfileFieldCategory) =>
    resolveProfileFieldText(category.label, locale);
  // Keep the same list mounted when a second category is added so the
  // open panels and the new heading's focus survive the save.
  const sortable = !archived && permissions.canManage;
  const atLimit = total >= PROFILE_FIELD_LIMITS.maxFields;
  if (!visible.length)
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon" illustration="files">
            <FolderIcon aria-hidden weight="duotone" />
          </EmptyMedia>
          <EmptyTitle>
            {archived ? t("empty_archived") : t("categories.empty")}
          </EmptyTitle>
          <EmptyDescription>
            {archived ? t("empty_archived_desc") : t("categories.empty_desc")}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );

  const renderItem = (
    category: ProfileFieldCategory,
    handle: React.ReactNode,
  ) => {
    const items = byCategory.get(category.id) ?? [];
    const label = labelOf(category);
    return (
      <Collapsible defaultOpen>
        <div className="flex min-w-0 items-center gap-1 p-2">
          {visible.length > 1 ? handle : null}
          <CollapsibleTrigger
            className="group focus-visible:ring-ring flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md p-2 text-start text-sm font-semibold focus-visible:ring-2"
            id={`profile-category-${category.id}`}
          >
            <CaretRightIcon
              aria-hidden
              className="size-4 shrink-0 transition-transform duration-200 group-aria-expanded:rotate-90 motion-reduce:transition-none"
            />
            <FolderIcon
              aria-hidden
              className="text-muted-foreground size-5 shrink-0"
              weight="duotone"
            />
            <span className="wrap-anywhere">{label}</span>
          </CollapsibleTrigger>
          {!archived && permissions.canManage ? (
            <>
              <Button
                aria-label={t("categories.add_field", { name: label })}
                disabled={atLimit}
                disabledTooltip={
                  atLimit
                    ? t("limit", { max: PROFILE_FIELD_LIMITS.maxFields })
                    : undefined
                }
                onClick={() =>
                  onEdit({ mode: "create", categoryId: category.id })
                }
                size="sm"
                variant="outline"
              >
                <PlusIcon aria-hidden />
                <span className="hidden sm:inline">{t("create")}</span>
              </Button>
              <Button
                aria-label={t("categories.edit_named", { name: label })}
                onClick={() => onEdit({ mode: "category", category })}
                onFocus={prepareCategorySheet}
                onPointerDown={prepareCategorySheet}
                size="icon-sm"
                variant="ghost"
              >
                <PencilIcon aria-hidden weight="duotone" />
              </Button>
            </>
          ) : null}
          {!archived && permissions.canDelete && !items.length ? (
            <ConfirmActionAlertDialog
              description={t("categories.delete_desc")}
              icon={<TrashIcon aria-hidden weight="duotone" />}
              onSubmit={async ({ onClose }) => {
                const result = await onDelete(category.id);
                if ("error" in result) {
                  toast.error(t("categories.error"), {
                    description:
                      result.error.status === 409
                        ? t("categories.in_use")
                        : t("categories.error_desc"),
                  });
                  return;
                }
                toast.success(t("categories.deleted"), {
                  description: t("categories.deleted_desc", { name: label }),
                });
                onClose();
              }}
              textSubmit={t("categories.delete")}
              title={t("categories.delete_title", { name: label })}
            >
              <Button
                aria-label={t("categories.delete_title", { name: label })}
                size="icon-sm"
                variant="ghost"
              >
                <TrashIcon aria-hidden weight="duotone" />
              </Button>
            </ConfirmActionAlertDialog>
          ) : null}
        </div>
        <CollapsibleContent className="grid grid-rows-[1fr] transition-[grid-template-rows,opacity] duration-200 ease-in-out data-ending-style:grid-rows-[0fr] data-ending-style:opacity-0 data-ending-style:duration-150 data-starting-style:grid-rows-[0fr] data-starting-style:opacity-0 motion-reduce:transition-opacity">
          <div className="min-h-0 overflow-hidden">
            <div className="border-t [&>div]:rounded-t-none [&>div]:shadow-none [&>div]:ring-0">
              {items.length ? (
                renderFields(items, category.id)
              ) : (
                <p className="text-muted-foreground p-4 text-sm leading-relaxed">
                  {t("categories.no_fields")}
                </p>
              )}
            </div>
          </div>
        </CollapsibleContent>
      </Collapsible>
    );
  };
  const plain = visible.map(category => (
    <li className={itemClassName} key={category.id}>
      {renderItem(
        category,
        sortable ? <span aria-hidden className="size-8 shrink-0" /> : null,
      )}
    </li>
  ));
  return (
    <ul className="flex min-w-0 flex-col gap-3">
      {sortable ? (
        <React.Suspense fallback={plain}>
          <SortableCategories
            itemClassName={itemClassName}
            items={visible}
            labelOf={labelOf}
            onMove={reorder}
            renderItem={renderItem}
          />
        </React.Suspense>
      ) : (
        plain
      )}
    </ul>
  );
};
