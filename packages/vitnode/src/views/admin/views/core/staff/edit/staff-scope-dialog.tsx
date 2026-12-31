import type { PermissionStaffScope } from "@vitnode/api/lib/permission-staff";

import React from "react";
import { useTranslations } from "use-intl";

import type {
  StaffPermissionItem,
  StaffScopeFamily,
} from "@/views/admin/views/core/staff/staff-model";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useLastPresent } from "@/hooks/use-last-present";

const StaffScopeDialogContent = React.lazy(
  async () => await import("./scope/scope-dialog"),
);

/** Asks which items one permission covers, optionally for its whole module. */
export const StaffScopeDialog = ({
  families,
  items,
  onApply,
  onClose,
  permission,
  scopes,
}: {
  families: StaffScopeFamily[];
  /** Every permission, to find the others of its module that take a scope. */
  items: StaffPermissionItem[];
  onApply: (keys: string[], scope: PermissionStaffScope) => void;
  onClose: () => void;
  /** The permission to scope, or `null` while the dialog is closed. */
  permission: null | StaffPermissionItem;
  scopes: Readonly<Record<string, PermissionStaffScope | undefined>>;
}) => {
  const t = useTranslations("admin.staff.edit");
  const editingScope = useLastPresent(permission);
  const familyById = React.useMemo(
    () => new Map(families.map(family => [family.id, family] as const)),
    [families],
  );
  const editingFamily = editingScope?.scopeFamily
    ? (familyById.get(editingScope.scopeFamily) ?? {
        description: null,
        id: editingScope.scopeFamily,
        label: editingScope.scopeFamily,
      })
    : null;
  const editingModuleScoped = editingScope
    ? items.filter(
        item =>
          item.plugin === editingScope.plugin &&
          item.module === editingScope.module &&
          item.scopeFamily === editingScope.scopeFamily,
      )
    : [];

  return (
    <Dialog
      onOpenChange={open => {
        if (!open) onClose();
      }}
      open={permission !== null}
    >
      <DialogContent className="sm:max-w-lg">
        {editingScope && editingFamily ? (
          <>
            <DialogHeader>
              <DialogTitle className="text-balance">
                {t("scope.title", { permission: editingScope.label })}
              </DialogTitle>
              <DialogDescription className="text-pretty">
                {editingFamily.description ??
                  t("scope.desc", { family: editingFamily.label })}
              </DialogDescription>
            </DialogHeader>
            <React.Suspense
              fallback={
                <div className="flex flex-col gap-3">
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                </div>
              }
            >
              <StaffScopeDialogContent
                family={editingFamily}
                moduleScopedCount={editingModuleScoped.length}
                onApply={(scope, applyToModule) => {
                  const keys = applyToModule
                    ? editingModuleScoped.map(item => item.key)
                    : [editingScope.key];
                  onApply(keys, scope);
                }}
                onCancel={onClose}
                value={scopes[editingScope.key]}
              />
            </React.Suspense>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
};
