import type { QueryClient } from "@tanstack/react-query";
import type {
  PermissionStaffScope,
  PermissionStaffType,
} from "@vitnode/api/lib/permission-staff";

import { notFound } from "@tanstack/react-router";
import { deepMerge } from "@vitnode/api/lib/i18n/deep-merge";

import type { PluginRouteTranslator } from "@/routing";
import type {
  StaffPluginGroup,
  StaffScopeFamily,
} from "@/views/admin/views/core/staff/staff-model";
import type {
  AdminStaffRole,
  AdminStaffRow,
} from "@/views/admin/views/core/staff/staff-query";

import { adminStaffPermissions } from "@/views/admin/views/core/shared/admin-permissions";
import {
  buildStaffPermissionGroups,
  buildStaffScopeFamilies,
  chunkStaffLabelKeys,
  grantedStaffPermissionKeys,
  grantedStaffScopes,
  normalizeStaffEntryId,
  staffLabelKeys,
  staffLabelLookupFrom,
  STAFF_TYPE_SEGMENT,
  staffListHref,
  staffPermissionItems,
} from "@/views/admin/views/core/staff/staff-model";

import type { AdminScreenContext } from "../screen";

import { intlQueryOptions, MAX_NAMESPACES } from "../../i18n/query";
import { adminIdentityOf } from "../identity";
import { missingAdminRecord, requireAdminPermission } from "../screen";
import { adminStaffCatalogQuery, adminStaffEntryQuery } from "./query";

export { ADMIN_STAFF_EDIT_NAMESPACES } from "../namespaces";

export const loadStaffPermissionLabels = async ({
  keys,
  locale,
  queryClient,
}: {
  keys: readonly string[];
  locale: string;
  queryClient: QueryClient;
}): Promise<Record<string, unknown>> => {
  let merged: Record<string, unknown> = {};

  for (const namespaces of chunkStaffLabelKeys(keys, MAX_NAMESPACES)) {
    const intl = await queryClient.query({
      ...intlQueryOptions({ locale, namespaces }),
      staleTime: "static",
    });
    // Deep: two chunks can each carry part of one plugin's root object.
    merged = deepMerge(merged, intl.messages);
  }

  return merged;
};

/** The entry, reduced to what the screen actually renders about it. */
export interface AdminStaffEditSubject {
  protected: boolean;
  role: AdminStaffRole | null;
  self: boolean;
  user: AdminStaffRow["user"];
}

export interface AdminStaffEditRouteData {
  backHref: string;
  backLabel: string;
  families: StaffScopeFamily[];
  grantedKeys: string[];
  grantedScopes: Record<string, PermissionStaffScope>;
  id: string;
  plugins: StaffPluginGroup[];
  subject: AdminStaffEditSubject;
  title: string;
  type: PermissionStaffType;
  unrestricted: boolean;
}

export const loadAdminStaffEditRoute = async ({
  adminAccess,
  id: raw,
  locale,
  queryClient,
  t,
  type,
}: AdminScreenContext & {
  /** The `$id` segment, exactly as it was typed. Nothing has checked it yet. */
  id: string;
  t: PluginRouteTranslator;
  type: PermissionStaffType;
}): Promise<AdminStaffEditRouteData> => {
  requireAdminPermission(adminAccess, adminStaffPermissions(type).edit);

  const id = normalizeStaffEntryId(raw);
  if (id === null) {
    // TanStack Router's own control-flow signal.
    // oxlint-disable-next-line typescript/only-throw-error
    throw notFound();
  }

  const adminUserId = adminIdentityOf(adminAccess);

  const [catalog, entry] = await Promise.all([
    queryClient.query({
      ...adminStaffCatalogQuery({ adminUserId }),
      staleTime: "static",
    }),
    queryClient
      .query({
        ...adminStaffEntryQuery({ adminUserId, id, type }),
        staleTime: "static",
      })
      .catch(missingAdminRecord),
  ]);

  const labels = await loadStaffPermissionLabels({
    keys: staffLabelKeys({ catalog, type }),
    locale,
    queryClient,
  });

  const label = staffLabelLookupFrom(labels);
  const plugins = buildStaffPermissionGroups({ catalog, label, type });

  return {
    backHref: staffListHref(type),
    backLabel: t(`admin.staff.create.back_${STAFF_TYPE_SEGMENT[type]}`),
    families: buildStaffScopeFamilies({ catalog, label }),
    grantedKeys: [...grantedStaffPermissionKeys(entry.permissions)],
    grantedScopes: grantedStaffScopes(
      entry.permissions,
      staffPermissionItems(plugins),
    ),
    id,
    plugins,
    subject: {
      protected: entry.protected,
      role: entry.role,
      self: entry.self,
      user: entry.user,
    },
    title: t("admin.staff.edit.title"),
    type,
    unrestricted: entry.unrestricted,
  };
};
