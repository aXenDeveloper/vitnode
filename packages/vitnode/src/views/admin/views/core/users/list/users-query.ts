import { queryOptions } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";

import type {
  AdminTablePage,
  AdminTableParams,
  RawAdminTableParams,
} from "@/views/admin/table/params";
import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { fetcherClient } from "@/lib/fetcher-client";
import { RECORD_STALE_TIME } from "@/lib/query-freshness";
import { fetcher } from "@/tanstack/fetcher";
import {
  AdminRequestError,
  describeAdminParams,
} from "@/views/admin/admin-request";
import {
  ADMIN_USERS_TABLE_CONTRACT,
  type AdminUsersOrderBy,
  normalizeAdminDeletionFilter,
  normalizeAdminRoleFilter,
} from "@/views/admin/table/contracts";
import { normalizeAdminTableParams } from "@/views/admin/table/params";
import {
  ADMIN_USERS_SCREEN,
  adminScopedQueryKey,
  adminScopedQueryRoot,
} from "@/views/admin/views/core/shared/admin-scope";

export {
  ADMIN_USER_DELETION_FILTERS,
  ADMIN_USERS_ORDER_BY,
  ADMIN_USERS_TABLE_CONTRACT,
  type AdminUsersOrderBy,
  normalizeAdminDeletionFilter,
  normalizeAdminRoleFilter,
} from "@/views/admin/table/contracts";

/** What the table shows when the URL asks for no particular order. */
export const ADMIN_USERS_DEFAULT_ORDER = {
  column: "createdAt",
  order: "desc",
} as const;

export interface AdminUsersParams extends AdminTableParams<AdminUsersOrderBy> {
  /** `pending`, `failed` or both, comma-separated. */
  deletion?: string;
  roleId?: string;
}

export type RawAdminUsersParams = RawAdminTableParams & {
  deletion?: null | string | string[] | undefined;
  roleId?: null | string | string[] | undefined;
};

export const normalizeAdminUsersParams = (
  raw: RawAdminUsersParams = {},
): AdminUsersParams => {
  const params: AdminUsersParams = normalizeAdminTableParams(
    raw,
    ADMIN_USERS_TABLE_CONTRACT,
  );
  const roleId = normalizeAdminRoleFilter(raw.roleId);
  if (roleId !== undefined) params.roleId = roleId;
  const deletion = normalizeAdminDeletionFilter(raw.deletion);
  if (deletion !== undefined) params.deletion = deletion;

  return params;
};

/** One role, with every translation of its name - resolved where it is rendered. */
export interface AdminUserRole {
  color: null | string;
  id: number;
  name: { languageCode: string; name: string }[];
  prefix?: null | string;
}

export interface AdminUserRow {
  avatarColor: string;
  avatarUrl: null | string;
  birthday: Date | null | string;
  createdAt: Date | string;
  deletion?: null | {
    scheduledAt: Date | string;
    status: "failed" | "pending";
  };
  email: string;
  emailVerified: boolean;
  id: number;
  /** An account hold keeps the user from signing in. */
  isHeld: boolean;
  language: string;
  name: string;
  nameCode: string;
  newsletter: boolean;
  role: AdminUserRole;
  roleId: number;
  secondaryRoles: AdminUserRole[];
}

export type AdminUsersPage = AdminTablePage<AdminUserRow>;

export type AdminUsersPageFetcher = (
  params: AdminUsersParams,
  options?: { signal?: AbortSignal },
) => Promise<AdminUsersPage>;

export const fetchAdminUsersPage: AdminUsersPageFetcher = async (
  params,
  { signal } = {},
) => {
  const response = await fetcher({
    plugin: manifest.id,
    args: { query: params },
    method: "get",
    module: "admin/users",
    options: { signal },
    path: "/list",
  });

  if (!response.ok) {
    throw new AdminRequestError(
      response.status,
      "the users list",
      describeAdminParams(params),
    );
  }

  return await response.json();
};

export const adminUsersQueryRoot = (adminUserId: AdminIdentity) =>
  adminScopedQueryRoot(ADMIN_USERS_SCREEN, adminUserId);

export const adminUsersQueryKey = ({
  adminUserId,
  params,
}: {
  adminUserId: AdminIdentity;
  params: AdminUsersParams;
}) => adminScopedQueryKey(ADMIN_USERS_SCREEN, adminUserId, "list", params);

export const adminUsersQueryOptions = ({
  adminUserId,
  fetchPage = fetchAdminUsersPage,
  params,
}: {
  adminUserId: AdminIdentity;
  fetchPage?: AdminUsersPageFetcher;
  params: AdminUsersParams;
}) =>
  queryOptions({
    queryFn: async ({ signal }) => await fetchPage(params, { signal }),
    queryKey: adminUsersQueryKey({ adminUserId, params }),
    retry: false,
    /** {@link RECORD_STALE_TIME} - Members are created, edited and verified by people; this window catches another administrator's edit. */
    staleTime: RECORD_STALE_TIME,
  });

/* -------------------------------------------------------------------------- */
/*                                 User search                                */
/* -------------------------------------------------------------------------- */

/** The columns a user picker needs: enough to identify a person on sight. */
export interface AdminUserOption {
  avatarColor: string;
  id: number;
  name: string;
  nameCode: string;
  role: { color: null | string; prefix: null | string };
}

/** The signature every user picker takes, wherever the read comes from. */
export type AdminUserSearchOptions = (
  search: string,
) => Promise<AdminUserOption[]>;

/** How many matches a picker asks for. */
export const ADMIN_USER_SEARCH_LIMIT = 20;

/** The rows a picker should offer, out of the page the API returned. Pure. */
export const adminUserOptionsFrom = (
  page: Pick<AdminUsersPage, "edges">,
): AdminUserOption[] =>
  page.edges.map(({ avatarColor, id, name, nameCode, role }) => ({
    avatarColor,
    id,
    name,
    nameCode,
    role: { color: role.color, prefix: role.prefix ?? null },
  }));

/**
 * Searches users for a user picker, from the browser with the admin's
 * session (`admin/users/list`). Resolves with the first 20 matches, or `[]` -
 * never throws: an error response resolves with `[]`, and a thrown error
 * (e.g. network) is also logged to the console. Browser-only.
 */
export const searchAdminUsersInBrowser: AdminUserSearchOptions =
  async search => {
    try {
      const response = await fetcherClient({
        plugin: manifest.id,
        args: { query: { first: String(ADMIN_USER_SEARCH_LIMIT), search } },
        method: "get",
        module: "admin/users",
        path: "/list",
        options: { credentials: "include" },
      });
      if (!response.ok) return [];

      return adminUserOptionsFrom(await response.json());
    } catch (error) {
      // The picker answers with an empty list, so this is the only trace.
      // oxlint-disable-next-line no-console
      console.error("[admin] the user search could not be read", error);

      return [];
    }
  };
