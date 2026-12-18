import type { PermissionStaffType } from "@vitnode/api/lib/permission-staff";

import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";
import type {
  AdminStaffPage,
  AdminStaffRow,
} from "@/views/admin/views/core/staff/staff-query";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { DateFormat } from "@/components/date-format";
import { RoleFormat } from "@/components/role-format";
import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { ContentDataTable } from "@/components/table/content";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { LockIcon } from "@/icons/lock";
import { PencilIcon } from "@/icons/pencil";
import { ShieldStarIcon } from "@/icons/shield-star";
import { TrashIcon } from "@/icons/trash";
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
  const permissions = adminStaffPermissions(type);
  const canEdit = useAdminStaffPermission(permissions.edit);
  const canDelete = useAdminStaffPermission(permissions.delete);

  if (row.protected || row.self) {
    return (
      <div className="flex justify-end">
        <TooltipWithContent text={row.protected ? t("protected") : t("self")}>
          <span className="text-muted-foreground inline-flex p-2">
            <LockIcon className="size-4" />
          </span>
        </TooltipWithContent>
      </div>
    );
  }

  if (!canEdit && !canDelete) return null;

  return (
    <div className="flex items-center justify-end gap-1">
      {canEdit && (
        <Link
          aria-label={t("table.edit")}
          className={buttonVariants({ size: "icon-sm", variant: "ghost" })}
          to={staffEditHref(type, row.id)}
        >
          <PencilIcon />
        </Link>
      )}

      {canDelete && (
        <ConfirmActionAlertDialog
          description={t("delete.desc")}
          icon={<TrashIcon />}
          onSubmit={async ({ onClose }) => {
            const result = await onDelete({ id: row.id, type });
            if ("error" in result) {
              if (isAdminConfirmationCancelled(result.error)) return;

              toast.error(tGlobal("errors.title"), {
                description: tGlobal("errors.internal_server_error"),
              });

              return;
            }

            toast.success(t("delete.success"));
            onClose();
            onDeleted?.();
          }}
          textSubmit={t("delete.confirm")}
          title={t("delete.title")}
        >
          <Button
            aria-label={t("delete.title")}
            size="icon-sm"
            variant="destructive"
          >
            <TrashIcon />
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
              <RoleFormat role={row.role} />
            ) : (
              <span className="text-muted-foreground">—</span>
            ),
          header: t("role"),
        },
        {
          accessorKey: "user",
          cell: ({ row }) =>
            row.user ? (
              <StaffUserFormatContent user={row.user} />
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
        description: tType("noResults.description"),
        icon: <ShieldStarIcon />,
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
