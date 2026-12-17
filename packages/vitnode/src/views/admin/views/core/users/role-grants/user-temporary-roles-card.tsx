import { Link } from "@tanstack/react-router";
import { HourglassIcon } from "lucide-react";
import { useFormatter, useTranslations } from "use-intl";

import type { RoleSearch } from "@/components/form/fields/input-roles";
import type { UserOption } from "@/components/form/fields/input-users";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { RoleFormat } from "@/components/role-format";
import { Skeleton } from "@/components/ui/skeleton";

import type {
  AdminRoleGrantInput,
  AdminUserRoleGrants,
} from "./role-grants-api";

import { DetailFrame } from "../detail/user-profile-cards";
import {
  GrantRoleAction,
  RoleGrantExpiry,
  RoleGrantSourceBadge,
  useRoleGrantActions,
} from "./role-grants-content";

export interface UserTemporaryRolesCardProps {
  /** `false` hides grant, extend, end and keep: the admin lacks `roles:can_manage_temporary_roles`. */
  canManage: boolean;
  data: AdminUserRoleGrants | undefined;
  onCreate: (
    values: AdminRoleGrantInput,
  ) => Promise<AdminMutationResult<{ extended: boolean }>>;
  onEnd: (id: number, keep: boolean) => Promise<AdminMutationResult<true>>;
  onExtend: (id: number, days: number) => Promise<AdminMutationResult<unknown>>;
  searchRoles: RoleSearch;
  searchUsers: (search: string) => Promise<UserOption[]>;
  user: UserOption;
}

const CardSkeleton = () => (
  <div aria-hidden="true" className="flex flex-col gap-3">
    <Skeleton className="h-5 w-32" />
    <Skeleton className="h-4 w-48" />
  </div>
);

/**
 * The member's temporary roles on their AdminCP page: when each ends, which
 * role comes back, and the same extend / end / keep actions as the Temporary
 * roles tab.
 */
export const UserTemporaryRolesCard = ({
  canManage,
  data,
  onCreate,
  onEnd,
  onExtend,
  searchRoles,
  searchUsers,
  user,
}: UserTemporaryRolesCardProps) => {
  const t = useTranslations("admin.role_automation.grants");
  const format = useFormatter();
  const { dialogs, rowActions } = useRoleGrantActions({ onEnd, onExtend });

  return (
    <DetailFrame
      action={
        canManage ? (
          <GrantRoleAction
            compact
            defaultUser={user}
            onSave={onCreate}
            searchRoles={searchRoles}
            searchUsers={searchUsers}
          />
        ) : null
      }
      contentClassName="flex flex-col gap-4"
      icon={HourglassIcon}
      title={t("user_card.title")}
    >
      {data === undefined ? (
        <CardSkeleton />
      ) : data.active.length === 0 ? (
        <p className="text-muted-foreground text-sm leading-relaxed">
          {t("user_card.empty")}
        </p>
      ) : (
        <ul className="flex flex-col gap-4">
          {data.active.map(grant => (
            <li
              className="flex items-start justify-between gap-3"
              key={grant.id}
            >
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <RoleFormat role={grant.role} />
                  <RoleGrantSourceBadge source={grant.source} />
                </div>
                <span className="text-sm">
                  <RoleGrantExpiry expiresAt={grant.expiresAt} />
                </span>
                <span className="text-muted-foreground flex flex-wrap items-center gap-1 text-sm">
                  {t("columns.after")}:
                  {grant.previousRole ? (
                    <RoleFormat role={grant.previousRole} />
                  ) : (
                    <span>{t("after_secondary")}</span>
                  )}
                </span>
              </div>
              {canManage ? rowActions(grant) : null}
            </li>
          ))}
        </ul>
      )}

      {data && data.ended.length > 0 ? (
        <div className="flex flex-col gap-2 border-t pt-4">
          <span className="text-muted-foreground text-sm font-medium">
            {t("user_card.ended_title")}
          </span>
          <ul className="flex flex-col gap-2">
            {data.ended.map(grant => (
              <li
                className="flex flex-wrap items-center gap-2 text-sm"
                key={grant.id}
              >
                <RoleFormat role={grant.role} />
                <span className="text-muted-foreground tabular-nums">
                  {grant.endedAt
                    ? format.dateTime(new Date(grant.endedAt), {
                        dateStyle: "medium",
                      })
                    : null}
                </span>
                {grant.endReason ? (
                  <span className="text-muted-foreground">
                    {t(`end_reasons.${grant.endReason}`)}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {canManage ? (
        <Link
          className="relative w-fit text-sm underline-offset-4 hover:underline pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3"
          search={{ search: user.name }}
          to="/admin/core/users/roles/temporary"
        >
          {t("user_card.view_all")}
        </Link>
      ) : null}
      {dialogs}
    </DetailFrame>
  );
};
