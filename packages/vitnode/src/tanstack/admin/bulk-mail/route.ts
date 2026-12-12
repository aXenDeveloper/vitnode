import { notFound } from "@tanstack/react-router";

import type { PluginRouteTranslator } from "@/routing";
import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { ADMIN_BULK_MAIL_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";
import {
  adminBulkMailListQueryOptions,
  adminBulkMailQueryOptions,
} from "@/views/admin/views/core/users/bulk-mail/bulk-mail-query";

import type { AdminScreenContext } from "../screen";

import { adminIdentityOf } from "../identity";
import { requireAdminPermission } from "../screen";

export const ADMIN_BULK_MAIL_NAMESPACES = [
  "admin.bulk_mail",
  "core.global",
] as const;

export interface AdminBulkMailListRouteData {
  description: string;
  title: string;
}

export interface AdminBulkMailEditorRouteData {
  adminUserId: AdminIdentity;
  /** `null` for a new mail. */
  id: null | number;
  title: string;
}

export const loadAdminBulkMailListRoute = async ({
  adminAccess,
  queryClient,
  t,
}: AdminScreenContext & {
  t: PluginRouteTranslator;
}): Promise<AdminBulkMailListRouteData> => {
  requireAdminPermission(adminAccess, ADMIN_BULK_MAIL_PERMISSIONS.view);

  await queryClient.query({
    ...adminBulkMailListQueryOptions({
      adminUserId: adminIdentityOf(adminAccess),
      page: 1,
    }),
    staleTime: "static",
  });

  return {
    description: t("admin.bulk_mail.desc"),
    title: t("admin.bulk_mail.title"),
  };
};

const notFoundError = () => {
  // TanStack Router's own control-flow signal.
  // oxlint-disable-next-line typescript/only-throw-error
  throw notFound();
};

export const loadAdminBulkMailEditorRoute = async ({
  adminAccess,
  id: raw,
  queryClient,
  t,
}: AdminScreenContext & {
  /** The `$id` segment as typed, or `undefined` for a new mail. */
  id?: string;
  t: PluginRouteTranslator;
}): Promise<AdminBulkMailEditorRouteData> => {
  const adminUserId = adminIdentityOf(adminAccess);
  if (raw === undefined) {
    requireAdminPermission(adminAccess, ADMIN_BULK_MAIL_PERMISSIONS.create);

    return {
      adminUserId,
      id: null,
      title: t("admin.bulk_mail.editor.create_title"),
    };
  }

  requireAdminPermission(adminAccess, ADMIN_BULK_MAIL_PERMISSIONS.view);
  if (!/^[1-9]\d{0,9}$/.test(raw)) notFoundError();
  const id = Number(raw);

  const mail = await queryClient
    .query({
      ...adminBulkMailQueryOptions({ adminUserId, id }),
      staleTime: "static",
    })
    .catch(() => null);
  if (!mail) notFoundError();

  return {
    adminUserId,
    id,
    title: t("admin.bulk_mail.editor.edit_title"),
  };
};
