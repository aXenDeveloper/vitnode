import type { PermissionStaffType } from "@vitnode/api/lib/permission-staff";

import {
  PlusIcon,
  ShieldIcon,
  UserIcon,
  UserPlusIcon,
} from "@phosphor-icons/react/ssr";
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
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardIcon,
  CardTitle,
} from "@/components/ui/card";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsPanels,
  TabsContent,
} from "@/components/ui/tabs";
import { isAdminConfirmationCancelled } from "@/views/admin/views/core/shared/admin-mutation";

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
    <Card>
      <CardHeader>
        <CardIcon>
          <UserPlusIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle render={<h2 />}>{t("assign_to")}</CardTitle>
      </CardHeader>
      <CardContent>
        <Tabs
          value={target}
          onValueChange={(value: unknown) => {
            if (value === "role" || value === "user") setTarget(value);
          }}
          className="gap-4"
        >
          <TabsList
            aria-label={t("assign_to")}
            className="w-full items-stretch overflow-x-visible data-[orientation=horizontal]:h-auto pointer-coarse:data-[orientation=horizontal]:h-auto"
          >
            <TabsTrigger
              className="h-auto min-h-7.5 min-w-0 wrap-anywhere whitespace-normal max-sm:gap-1 max-sm:px-1 max-sm:[&_svg]:hidden"
              value="role"
              disabled={isLoading}
            >
              <ShieldIcon aria-hidden weight="duotone" />
              {t("tabs.role")}
            </TabsTrigger>
            <TabsTrigger
              className="h-auto min-h-7.5 min-w-0 wrap-anywhere whitespace-normal max-sm:gap-1 max-sm:px-1 max-sm:[&_svg]:hidden"
              value="user"
              disabled={isLoading}
            >
              <UserIcon aria-hidden weight="duotone" />
              {t("tabs.user")}
            </TabsTrigger>
          </TabsList>
          <TabsPanels>
            <TabsContent value="role" className="flex flex-col gap-2">
              <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
                {t("tabs.role_desc")}
              </p>
              <AsyncPicker<AdminRoleOption>
                disabled={isLoading}
                onSelect={setRole}
                renderOption={item => (
                  <RoleFormat
                    className={cn(
                      "max-w-full",
                      !item.color && "text-foreground",
                    )}
                    role={item}
                  />
                )}
                search={searchRoles}
                searchPlaceholder={t("select_role")}
                selectedIds={role ? [role.id] : []}
                trigger={
                  role ? (
                    <RoleFormat
                      className={cn(
                        "max-w-full",
                        !role.color && "text-foreground",
                      )}
                      role={role}
                    />
                  ) : (
                    <span className="text-muted-foreground">
                      {t("select_role")}
                    </span>
                  )
                }
              />
            </TabsContent>
            <TabsContent value="user" className="flex flex-col gap-2">
              <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
                {t("tabs.user_desc")}
              </p>
              <AsyncPicker<AdminUserOption>
                disabled={isLoading}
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
            </TabsContent>
          </TabsPanels>
        </Tabs>
      </CardContent>
      <CardFooter className="justify-end">
        <Button
          className="w-full sm:w-auto"
          disabled={!canSubmit}
          isLoading={isLoading}
          onClick={onSubmit}
        >
          <PlusIcon aria-hidden />
          {t("submit")}
        </Button>
      </CardFooter>
    </Card>
  );
};
