import type { MediaSettings } from "@vitnode/api/lib/media-settings";
import type { NewMemberLinkPolicy } from "@vitnode/api/lib/moderation/spam/const";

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
import { describeAdminParams } from "@/views/admin/admin-request";
import {
  ADMIN_ROLES_TABLE_CONTRACT,
  type AdminRolesOrderBy,
} from "@/views/admin/table/contracts";
import { normalizeAdminTableParams } from "@/views/admin/table/params";
import { readAdminJson } from "@/views/admin/views/core/shared/admin-read";
import {
  ADMIN_ROLES_SCREEN,
  adminScopedQueryKey,
  adminScopedQueryRoot,
} from "@/views/admin/views/core/shared/admin-scope";

export {
  ADMIN_ROLES_ORDER_BY,
  ADMIN_ROLES_TABLE_CONTRACT,
  type AdminRolesOrderBy,
} from "@/views/admin/table/contracts";

export const ADMIN_ROLES_DEFAULT_ORDER = {
  column: "updatedAt",
  order: "desc",
} as const;

/** How many matches a picker or a filter dropdown asks for. */
export const ADMIN_ROLE_SEARCH_LIMIT = 20;

export type AdminRolesParams = AdminTableParams<AdminRolesOrderBy>;

export const normalizeAdminRolesParams = (
  raw: RawAdminTableParams = {},
): AdminRolesParams =>
  normalizeAdminTableParams(raw, ADMIN_ROLES_TABLE_CONTRACT);

/** One row of the roles table - everything the edit dialog re-opens with. */
export interface AdminRoleRow {
  allowBrowseAnonymously: boolean;
  allowCloseOwnContent: boolean;
  allowDeleteAccount?: boolean;
  allowDeleteOwnContent: boolean;
  allowEditOwnContent: boolean;
  allowEditPersonalInfo: boolean;
  allowHideOwnContent: boolean;
  allowMentions: boolean;
  allowSuggestTags: boolean;
  allowUploadAvatar: boolean;
  allowUploadCover: boolean;
  allowUploadFiles: boolean;
  mediaSettings?: MediaSettings;
  bypassWordFilter: boolean;
  color: null | string;
  createdAt: Date | string;
  default: boolean;
  /** What members may upload into editors: `image`, `video`, `attachment`. */
  editorUploadKinds: string[];
  editOwnContentMinutes: null | number;
  forceBrowseAnonymously: boolean;
  /** The role has a row in `core_admin_permissions`, so editing it is elevated. */
  grantsAdmin: boolean;
  guest: boolean;
  id: number;
  maxAvatarSize: number;
  maxCoverSize: number;
  maxFollowing: null | number;
  maxMentionsPerItem: null | number;
  maxStorageForSubmit: null | number;
  name: { languageCode: string; name: string }[];
  newMemberLinks: NewMemberLinkPolicy;
  prefix: null | string;
  protected: boolean;
  requireMfa: boolean;
  root: boolean;
  totalMaxStorage: null | number;
  updatedAt: Date | string;
  usersCount: number;
}

export type AdminRolesPage = AdminTablePage<AdminRoleRow>;

export type AdminRolesPageFetcher = (
  params: AdminRolesParams,
) => Promise<AdminRolesPage>;

export const fetchAdminRolesPage: AdminRolesPageFetcher = async params => {
  const response = await fetcher({
    plugin: manifest.id,
    args: { query: params },
    method: "get",
    module: "admin/roles",
    path: "/list",
  });

  return await readAdminJson(
    response,
    "the roles list",
    describeAdminParams(params),
  );
};

export const adminRolesQueryRoot = (adminUserId: AdminIdentity) =>
  adminScopedQueryRoot(ADMIN_ROLES_SCREEN, adminUserId);

export const adminRolesQueryKey = ({
  adminUserId,
  params,
}: {
  adminUserId: AdminIdentity;
  params: AdminRolesParams;
}) => adminScopedQueryKey(ADMIN_ROLES_SCREEN, adminUserId, "list", params);

export const adminRolesQueryOptions = ({
  adminUserId,
  fetchPage = fetchAdminRolesPage,
  params,
}: {
  adminUserId: AdminIdentity;
  fetchPage?: AdminRolesPageFetcher;
  params: AdminRolesParams;
}) =>
  queryOptions({
    queryFn: async () => await fetchPage(params),
    queryKey: adminRolesQueryKey({ adminUserId, params }),
    retry: false,
    /** {@link RECORD_STALE_TIME} - Roles change when somebody edits them, and rarely. */
    staleTime: RECORD_STALE_TIME,
  });

export interface AdminRoleOption {
  color: null | string;
  id: number;
  name: { languageCode: string; name: string }[];
  prefix: null | string;
}

/** The signature every role picker takes, wherever the read comes from. */
export type AdminRoleSearch = (search: string) => Promise<AdminRoleOption[]>;

export const adminRoleOptionsFrom = (
  page: Pick<AdminRolesPage, "edges">,
): AdminRoleOption[] =>
  page.edges
    .filter(role => !role.guest)
    .map(({ color, id, name, prefix }) => ({ color, id, name, prefix }));

/**
 * Searches roles for a role picker, from the browser with the admin's
 * session (`admin/roles/list`). Leaves out the guest role. Resolves with the
 * first 20 matches, and rejects when the request fails. Browser-only.
 */
export const searchAdminRolesInBrowser: AdminRoleSearch = async search => {
  const response = await fetcherClient({
    plugin: manifest.id,
    args: { query: { first: String(ADMIN_ROLE_SEARCH_LIMIT), search } },
    method: "get",
    module: "admin/roles",
    path: "/list",
  });

  return adminRoleOptionsFrom(await readAdminJson(response, "the role search"));
};
