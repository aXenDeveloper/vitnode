import type { PermissionStaffType } from "@vitnode/api/lib/permission-staff";

import {
  LockIcon,
  PencilIcon,
  ShieldStarIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";
import type {
  AdminStaffPage,
  AdminStaffRow,
} from "@/views/admin/views/core/staff/staff-query";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { DateFormat } from "@/components/date-format";
import { RoleFormat } from "@/components/role-format";
import { resolveRoleName } from "@/components/role-name";
import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { ContentDataTable } from "@/components/table/content";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { sharedItemPart } from "@/tanstack/view-transitions/shared";
import { isAdminConfirmationCancelled } from "@/views/admin/views/core/shared/admin-mutation";
import { adminStaffPermissions } from "@/views/admin/views/core/shared/admin-permissions";
import {
  STAFF_TYPE_SEGMENT,
  staffEditHref,
} from "@/views/admin/views/core/staff/staff-model";
import { ADMIN_STAFF_DEFAULT_ORDER } from "@/views/admin/views/core/staff/staff-query";

import { StaffUserFormatContent } from "./staff-user-format-content";

export interface StaffTableProps {
  data: AdminStaffPage;
  onDelete: (args: {
    id: number;
    type: PermissionStaffType;
  }) => Promise<AdminMutationResult<unknown>>;
  onDeleted?: () => void;
  type: PermissionStaffType;
}

const StaffRowActions = ({
  onDelete,
  onDeleted,
  row,
  type,
}: {
  onDelete: StaffTableProps["onDelete"];
  onDeleted?: () => void;
  row: AdminStaffRow;
  type: PermissionStaffType;
}) => {
  const t = useTranslations("admin.staff");
  const tGlobal = useTranslations("core.global");
  const locale = useLocale();
  const permissions = adminStaffPermissions(type);
  const canEdit = useAdminStaffPermission(permissions.edit);
  const canDelete = useAdminStaffPermission(permissions.delete);

  if (row.protected || row.self) {
    const reason = row.protected ? t("protected") : t("self");

    return (
      <div className="flex justify-end">
        <TooltipWithContent text={reason}>
          <span className="text-muted-foreground inline-flex p-2">
            <LockIcon aria-hidden className="size-4" weight="duotone" />
            <span className="sr-only">{reason}</span>
          </span>
        </TooltipWithContent>
      </div>
    );
  }

  if (!canEdit && !canDelete) return null;

  const name = row.role
    ? resolveRoleName(row.role, locale)
    : (row.user?.name ?? "");

  return (
    <div className="flex items-center justify-end gap-1">
      {canEdit && (
        <Link
          aria-label={t("table.edit")}
          className={buttonVariants({ size: "icon-sm", variant: "ghost" })}
          to={staffEditHref(type, row.id)}
        >
          <PencilIcon aria-hidden weight="duotone" />
        </Link>
      )}

      {canDelete && (
        <ConfirmActionAlertDialog
          description={t("delete.desc")}
          icon={<TrashIcon aria-hidden weight="duotone" />}
          onSubmit={async ({ onClose }) => {
            const result = await onDelete({ id: row.id, type });
            if ("error" in result) {
              if (isAdminConfirmationCancelled(result.error)) return;

              toast.error(tGlobal("errors.title"), {
                description: tGlobal("errors.internal_server_error"),
              });

              return;
            }

            toast.success(t("delete.success"), {
              description: t("delete.success_desc", { name }),
            });
            onClose();
            onDeleted?.();
          }}
          textSubmit={t("delete.confirm")}
          title={t("delete.title", { name })}
        >
          <Button
            aria-label={t("delete.title", { name })}
            size="icon-sm"
            variant="destructive"
          >
            <TrashIcon aria-hidden weight="duotone" />
          </Button>
        </ConfirmActionAlertDialog>
      )}
    </div>
  );
};

export const StaffTableContent = ({
  data,
  onDelete,
  onDeleted,
  type,
}: StaffTableProps) => {
  const t = useTranslations("admin.staff.table");
  const tType = useTranslations(
    `admin.staff.${STAFF_TYPE_SEGMENT[type]}` as "admin.staff.admins",
  );

  return (
    <ContentDataTable<AdminStaffRow>
      columns={[
        {
          accessorKey: "role",
          cell: ({ row }) =>
            row.role ? (
              <RoleFormat
                role={row.role}
                {...sharedItemPart(staffEditHref(type, row.id), "title")}
              />
            ) : (
              <span className="text-muted-foreground">—</span>
            ),
          header: t("role"),
        },
        {
          accessorKey: "user",
          cell: ({ row }) =>
            row.user ? (
              <StaffUserFormatContent
                shared={part =>
                  sharedItemPart(staffEditHref(type, row.id), part)
                }
                user={row.user}
              />
            ) : (
              <span className="text-muted-foreground">—</span>
            ),
          header: t("user"),
        },
        {
          accessorKey: "unrestricted",
          cell: ({ row }) =>
            row.unrestricted ? (
              <Badge>{t("unrestricted")}</Badge>
            ) : (
              <Badge variant="secondary">{t("restricted")}</Badge>
            ),
          header: t("permissions"),
        },
        {
          accessorKey: "updatedAt",
          cell: ({ row }) => <DateFormat date={row.updatedAt} />,
          header: t("updatedAt"),
        },
        {
          align: "right",
          cell: ({ row }) => (
            <StaffRowActions
              onDelete={onDelete}
              onDeleted={onDeleted}
              row={row}
              type={type}
            />
          ),
          className: "w-10",
          header: "",
          id: "actions",
        },
      ]}
      customNoResults={{
        illustration: "roles",
        description: tType("noResults.description"),
        icon: <ShieldStarIcon aria-hidden weight="duotone" />,
        title: tType("noResults.title"),
      }}
      edges={data.edges}
      id={`staff-${STAFF_TYPE_SEGMENT[type]}-table`}
      order={{
        columns: ["updatedAt"],
        defaultOrder: ADMIN_STAFF_DEFAULT_ORDER,
      }}
      pageInfo={data.pageInfo}
    />
  );
};
