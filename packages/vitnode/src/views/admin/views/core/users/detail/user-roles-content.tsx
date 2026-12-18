import { PencilIcon, UsersIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";
import type { AdminRoleSearch } from "@/views/admin/views/core/users/roles/roles-query";
import type { TemporaryPrimaryRole } from "@/views/admin/views/core/users/users-mutations";

import { RoleFormat } from "@/components/role-format";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { TooltipWithContent } from "@/components/ui/tooltip";

import { DetailFrame } from "./user-profile-cards";

const UserRolesForm = React.lazy(async () => await import("./user-roles-form"));

export type UpdateAdminUserRoles = (
  id: number,
  input: {
    roleId: number;
    secondaryRoleIds: number[];
    /** Needed when `roleId` replaces a running temporary primary role. */
    temporaryPrimaryRole?: TemporaryPrimaryRole;
  },
) => Promise<AdminMutationResult<unknown>>;

/** A role as the card and the dialog both carry it. */
export interface UserRoleRef {
  color: null | string;
  id: number;
  name: { languageCode: string; name: string }[];
  prefix?: null | string;
}

/** A role the member holds until `expiresAt`. */
export interface UserTemporaryRole {
  expiresAt: Date | null | string;
  roleId: number;
  slot: "primary" | "secondary";
}

const NO_TEMPORARY_ROLES: UserTemporaryRole[] = [];

/** As tall as the form it stands in for, so the dialog opens at its size. */
const RolesFormSkeleton = () => (
  <div aria-hidden="true" className="flex flex-col gap-3">
    <Skeleton className="h-9 w-full" />
    <Skeleton className="h-72 w-full sm:h-96" />
    <Skeleton className="h-9 w-full" />
  </div>
);

export const UserRolesCardContent = ({
  canEdit = true,
  id,
  onUpdateRoles,
  role,
  searchRoles,
  secondaryRoles,
  temporaryRoles = NO_TEMPORARY_ROLES,
}: {
  canEdit?: boolean;
  id: number;
  onUpdateRoles: UpdateAdminUserRoles;
  role: UserRoleRef;
  searchRoles: AdminRoleSearch;
  secondaryRoles: UserRoleRef[];
  /** The member's running temporary roles, marked in the dialog. */
  temporaryRoles?: UserTemporaryRole[];
}) => {
  const t = useTranslations("admin.user.show");

  return (
    <DetailFrame
      action={
        canEdit ? (
          <Dialog>
            <TooltipWithContent text={t("editRoles")}>
              <DialogTrigger
                render={
                  <Button
                    aria-label={t("editRoles")}
                    size="icon-sm"
                    variant="ghost"
                  />
                }
              >
                <PencilIcon aria-hidden weight="duotone" />
              </DialogTrigger>
            </TooltipWithContent>

            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>{t("editRoles")}</DialogTitle>
              </DialogHeader>
              <React.Suspense fallback={<RolesFormSkeleton />}>
                <UserRolesForm
                  id={id}
                  onUpdateRoles={onUpdateRoles}
                  primaryRole={role}
                  searchRoles={searchRoles}
                  secondaryRoles={secondaryRoles}
                  temporaryRoles={temporaryRoles}
                />
              </React.Suspense>
            </DialogContent>
          </Dialog>
        ) : null
      }
      contentClassName="flex flex-col gap-4"
      icon={UsersIcon}
      title={t("rolesTitle")}
    >
      <div className="flex flex-col gap-1">
        <span className="text-muted-foreground text-sm">
          {t("primaryRole")}
        </span>
        <RoleFormat role={role} />
      </div>

      {secondaryRoles.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-muted-foreground text-sm">
            {t("secondaryRoles")}
          </span>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {secondaryRoles.map(item => (
              <RoleFormat key={item.id} role={item} />
            ))}
          </div>
        </div>
      )}
    </DetailFrame>
  );
};
