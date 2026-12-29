import {
  CheckIcon,
  EnvelopeIcon,
  EyeIcon,
  LockKeyIcon,
  PenIcon,
  UserFocusIcon,
  UserMinusIcon,
} from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";

import type { FilterOption } from "@/components/table/filters";
import type { AdminRoleSearch } from "@/views/admin/views/core/users/roles/roles-query";

import { Avatar } from "@/components/avatar";
import { DateFormat } from "@/components/date-format";
import { RoleFormat } from "@/components/role-format";
import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { ContentDataTable } from "@/components/table/content";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { UserFormat } from "@/components/user-format";
import { sharedItemPart } from "@/tanstack/view-transitions/shared";
import { ADMIN_USER_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";
import { IconAction } from "@/views/admin/views/core/shared/icon-action";

import type { AdminUserRow, AdminUsersPage } from "./users-query";

import { ADMIN_USERS_DEFAULT_ORDER } from "./users-query";

/** Verifying one user's email, from wherever the caller gets it done. */
export type VerifyAdminUserEmail = (
  id: number,
) => Promise<{ error?: unknown; name?: string }>;

export interface UsersAdminTableProps {
  data: AdminUsersPage;
  onVerifyEmail: VerifyAdminUserEmail;
  searchRoles: AdminRoleSearch;
}

const UserRowActions = ({
  onVerifyEmail,
  row,
}: {
  onVerifyEmail: VerifyAdminUserEmail;
  row: AdminUserRow;
}) => {
  const t = useTranslations("admin.user");
  const canView = useAdminStaffPermission(ADMIN_USER_PERMISSIONS.view);
  const canEdit = useAdminStaffPermission(ADMIN_USER_PERMISSIONS.edit);

  if (!canView) return null;

  const label = canEdit ? t("list.edit") : t("show.title");
  const Icon = canEdit ? PenIcon : EyeIcon;

  return (
    <>
      {canEdit && (
        <VerifyEmailButton
          emailVerified={row.emailVerified}
          id={row.id}
          name={row.name}
          onVerifyEmail={onVerifyEmail}
        />
      )}

      <TooltipWithContent text={label}>
        <Link
          aria-label={`${label} · ${row.name} (#${row.id})`}
          className={buttonVariants({ size: "icon", variant: "ghost" })}
          to={`/admin/core/users/${row.id}`}
        >
          <Icon aria-hidden weight="duotone" />
        </Link>
      </TooltipWithContent>
    </>
  );
};

const DeletionBadge = ({
  description,
  label,
  status,
}: {
  description: string;
  label: string;
  status: "failed" | "pending";
}) => (
  <TooltipWithContent text={description}>
    <Badge variant={status === "failed" ? "destructive" : "warning"}>
      <UserMinusIcon aria-hidden="true" weight="duotone" />
      {label}
      <span className="sr-only">: {description}</span>
    </Badge>
  </TooltipWithContent>
);

/**
 * Marks a user's email verified.
 *
 * A button and `React.useTransition` rather than a form binding: the write here
 * is an ordinary promise the caller supplied.
 *
 * The toast is the caller's, not this component's: what "it worked" should say
 * is the host's decision, and it does not belong in a table cell.
 */
const VerifyEmailButton = ({
  emailVerified,
  id,
  name,
  onVerifyEmail,
}: {
  emailVerified: boolean;
  id: number;
  name: string;
  onVerifyEmail: VerifyAdminUserEmail;
}) => {
  const t = useTranslations("admin.user.verify_email");
  const tError = useTranslations("core.global.errors");
  const [isPending, startTransition] = React.useTransition();

  if (emailVerified) return null;

  return (
    <IconAction
      aria-label={`${t("label")} · ${name} (#${id})`}
      isLoading={isPending}
      onClick={() => {
        startTransition(async () => {
          const result = await onVerifyEmail(id);

          if (result.error) {
            toast.error(tError("title"), {
              description: tError("internal_server_error"),
            });

            return;
          }

          toast.success(t("success"), { description: result.name });
        });
      }}
      tooltip={t("label")}
      type="button"
      variant="default"
    >
      <CheckIcon aria-hidden />
    </IconAction>
  );
};

export const UsersAdminTableContent = ({
  data,
  onVerifyEmail,
  searchRoles,
}: UsersAdminTableProps) => {
  const t = useTranslations("admin.user.list");
  const format = useFormatter();

  /**
   * The filter's options, as the dropdown wants them.
   *
   * The label is a rendered role rather than a string, so the colour a
   * community gave a role survives into the filter - and the untranslated names
   * become `keywords`, so typing a role's Polish name finds it while reading
   * English.
   */
  const onSearchRoles = React.useCallback(
    async (search: string): Promise<FilterOption[]> =>
      (await searchRoles(search)).map(role => ({
        keywords: role.name.map(item => item.name),
        label: <RoleFormat role={role} />,
        value: String(role.id),
      })),
    [searchRoles],
  );

  return (
    <ContentDataTable<AdminUserRow>
      columns={[
        {
          accessorKey: "name",
          cell: ({ row }) => (
            <div className="flex items-center gap-3">
              <Avatar
                size={32}
                user={row}
                {...sharedItemPart(`/admin/core/users/${row.id}`, "avatar")}
              />

              <div className="flex max-w-64 min-w-32 flex-col wrap-anywhere whitespace-normal">
                <div className="flex flex-wrap items-center gap-2">
                  <UserFormat
                    user={row}
                    {...sharedItemPart(`/admin/core/users/${row.id}`, "title")}
                  />
                  {row.isHeld ? (
                    <Badge variant="warning">
                      <LockKeyIcon aria-hidden weight="duotone" />
                      {t("onHold")}
                    </Badge>
                  ) : null}
                  {row.deletion ? (
                    <DeletionBadge
                      description={
                        row.deletion.status === "failed"
                          ? t("deletionFailedDesc")
                          : t("deletionScheduledDesc", {
                              date: format.dateTime(
                                new Date(row.deletion.scheduledAt),
                                { dateStyle: "long" },
                              ),
                            })
                      }
                      label={t(
                        row.deletion.status === "failed"
                          ? "deletionFailed"
                          : "deletionScheduled",
                      )}
                      status={row.deletion.status}
                    />
                  ) : null}
                </div>
                <span className="text-muted-foreground text-sm">
                  @{row.nameCode}
                </span>
              </div>
            </div>
          ),
          header: t("user"),
        },
        {
          accessorKey: "email",
          className: "min-w-52",
          cell: ({ row }) => {
            if (row.emailVerified) {
              return (
                <span className="block max-w-64 wrap-anywhere whitespace-normal">
                  {row.email}
                </span>
              );
            }

            return (
              <div className="flex items-center gap-2">
                <TooltipWithContent text={t("emailNotVerified")}>
                  <EnvelopeIcon
                    aria-hidden
                    className="text-destructive size-4 shrink-0"
                    weight="duotone"
                  />
                </TooltipWithContent>
                <span className="sr-only">{t("emailNotVerified")}</span>

                <span className="text-muted-foreground max-w-64 wrap-anywhere whitespace-normal italic">
                  {row.email}
                </span>
              </div>
            );
          },
          header: t("email"),
        },
        {
          accessorKey: "roleId",
          cell: ({ row }) => (
            <div className="flex flex-col items-start gap-1">
              <RoleFormat role={row.role} />
              {row.secondaryRoles.length > 0 && (
                <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                  {row.secondaryRoles.slice(0, 3).map(role => (
                    <RoleFormat key={role.id} role={role} />
                  ))}
                  {row.secondaryRoles.length > 3 && (
                    <span>+{row.secondaryRoles.length - 3}</span>
                  )}
                </div>
              )}
            </div>
          ),
          header: t("roles"),
        },
        {
          accessorKey: "createdAt",
          cell: ({ row }) => <DateFormat date={row.createdAt} />,
          header: t("createdAt"),
        },
        {
          align: "right",
          cell: ({ row }) => (
            <UserRowActions onVerifyEmail={onVerifyEmail} row={row} />
          ),
          className: "w-10",
          header: "",
          id: "actions",
        },
      ]}
      customNoResults={{
        description: t("noResults.description"),
        icon: <UserFocusIcon aria-hidden weight="duotone" />,
        title: t("noResults.title"),
      }}
      edges={data.edges}
      filters={[
        {
          id: "roleId",
          label: t("roles"),
          onSearch: onSearchRoles,
        },
        {
          id: "deletion",
          label: t("deletionFilter"),
          options: [
            { label: t("deletionScheduled"), value: "pending" },
            { label: t("deletionFailed"), value: "failed" },
          ],
        },
      ]}
      id="users-table"
      order={{
        columns: ["createdAt", "name"],
        defaultOrder: ADMIN_USERS_DEFAULT_ORDER,
      }}
      pageInfo={data.pageInfo}
      search
      searchPlaceholder={t("searchPlaceholder")}
    />
  );
};
