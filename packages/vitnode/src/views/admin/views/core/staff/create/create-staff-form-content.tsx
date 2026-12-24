import type { PermissionStaffType } from "@vitnode/api/lib/permission-staff";

import { PlusIcon, ShieldIcon, UserIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";
import type {
  AdminUserOption,
  AdminUserSearchOptions,
} from "@/views/admin/views/core/users/list/users-query";
import type {
  AdminRoleOption,
  AdminRoleSearch,
} from "@/views/admin/views/core/users/roles/roles-query";

import { Avatar } from "@/components/avatar";
import { AsyncPicker } from "@/components/form/common/async-picker";
import { RoleFormat } from "@/components/role-format";
import { Button } from "@/components/ui/button";
import { isAdminConfirmationCancelled } from "@/views/admin/views/core/shared/admin-mutation";

import { SelectableCard } from "../selectable-card";

export interface CreateStaffFormProps {
  /** Performs the write. Exactly one of `roleId`/`userId` is ever set. */
  onCreate: (args: {
    roleId?: number;
    type: PermissionStaffType;
    userId?: number;
  }) => Promise<AdminMutationResult<{ id: number }>>;
  /** Where a created entry is opened. Given the new entry's id. */
  onCreated: (id: number) => void;
  searchRoles: AdminRoleSearch;
  searchUsers: AdminUserSearchOptions;
  type: PermissionStaffType;
}

export const CreateStaffFormContent = ({
  onCreate,
  onCreated,
  searchRoles,
  searchUsers,
  type,
}: CreateStaffFormProps) => {
  const t = useTranslations("admin.staff.create");
  const [target, setTarget] = React.useState<"role" | "user">("role");
  const [role, setRole] = React.useState<AdminRoleOption | null>(null);
  const [user, setUser] = React.useState<AdminUserOption | null>(null);
  const [isLoading, setIsLoading] = React.useState(false);

  const canSubmit = target === "role" ? Boolean(role) : Boolean(user);

  const onSubmit = async () => {
    const payload =
      target === "role"
        ? role && { roleId: role.id }
        : user && { userId: user.id };
    if (!payload) return;

    setIsLoading(true);
    const result = await onCreate({ type, ...payload });

    if ("error" in result) {
      setIsLoading(false);
      if (isAdminConfirmationCancelled(result.error)) return;

      // `409` is the one refusal with a cause worth naming: that role or user is
      // already in this staff group, and the fix is to edit the existing entry.
      const exists = result.error.status === 409;
      toast.error(t(exists ? "already_exists" : "error"), {
        description: t(exists ? "already_exists_desc" : "error_desc"),
      });

      return;
    }

    toast.success(t("success"), { description: t("success_desc") });
    onCreated(result.data.id);
  };

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <h2 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
          {t("assign_to")}
        </h2>

        <div className="grid gap-3 sm:grid-cols-2">
          <SelectableCard
            description={t("tabs.role_desc")}
            icon={
              <span className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
                <ShieldIcon aria-hidden className="size-5" weight="duotone" />
              </span>
            }
            onSelect={() => {
              setTarget("role");
            }}
            selected={target === "role"}
            title={t("tabs.role")}
          />
          <SelectableCard
            description={t("tabs.user_desc")}
            icon={
              <span className="bg-muted text-muted-foreground flex size-10 shrink-0 items-center justify-center rounded-lg">
                <UserIcon aria-hidden className="size-5" weight="duotone" />
              </span>
            }
            onSelect={() => {
              setTarget("user");
            }}
            selected={target === "user"}
            title={t("tabs.user")}
          />
        </div>
      </div>

      <div>
        {/* Keyed: both branches are `AsyncPicker` in the same slot, so without a
            key React keeps one instance and its role results reach the user
            `renderOption`. */}
        {target === "role" ? (
          <AsyncPicker<AdminRoleOption>
            key="role"
            onSelect={setRole}
            renderOption={item => (
              <RoleFormat
                className={cn("max-w-full", !item.color && "text-foreground")}
                role={item}
              />
            )}
            search={searchRoles}
            searchPlaceholder={t("select_role")}
            selectedIds={role ? [role.id] : []}
            trigger={
              role ? (
                <RoleFormat
                  className={cn("max-w-full", !role.color && "text-foreground")}
                  role={role}
                />
              ) : (
                <span className="text-muted-foreground">
                  {t("select_role")}
                </span>
              )
            }
          />
        ) : (
          <AsyncPicker<AdminUserOption>
            key="user"
            onSelect={setUser}
            renderOption={item => (
              <div className="flex min-w-0 items-center gap-2">
                <Avatar size={24} user={item} />
                <span className="truncate font-medium">{item.name}</span>
                <span className="text-muted-foreground truncate text-sm">
                  @{item.nameCode}
                </span>
              </div>
            )}
            search={searchUsers}
            searchPlaceholder={t("search_user")}
            selectedIds={user ? [user.id] : []}
            trigger={
              user ? (
                <span className="flex min-w-0 items-center gap-2">
                  <Avatar size={20} user={user} />
                  <span className="truncate">{user.name}</span>
                </span>
              ) : (
                <span className="text-muted-foreground">
                  {t("select_user")}
                </span>
              )
            }
          />
        )}
      </div>

      <div className="flex justify-end">
        <Button disabled={!canSubmit} isLoading={isLoading} onClick={onSubmit}>
          <PlusIcon aria-hidden />
          {t("submit")}
        </Button>
      </div>
    </div>
  );
};
