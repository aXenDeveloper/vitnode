import type { LegalDocumentKind } from "@vitnode/api/lib/legal";

import type {
  AdminTableContract,
  AdminTableRouteSearch,
  UncheckedAdminTableSearch,
} from "../table-search";

import {
  adminTableSearchFrom,
  adminTableSearchParams,
  normalizeAdminTableSearch,
} from "../table-search";

/** AdminCP → System → Legal documents; the Terms of Service tab. */
export const ADMIN_LEGAL_PATH = "/admin/core/system/legal";

/** Each document is its own page, shown as a tab. */
export const ADMIN_LEGAL_TAB_PATHS = {
  privacy: `${ADMIN_LEGAL_PATH}/privacy`,
  terms: ADMIN_LEGAL_PATH,
} as const satisfies Record<LegalDocumentKind, string>;

/** The draft editor of one document. */
export const adminLegalEditorPath = (kind: LegalDocumentKind) =>
  `${ADMIN_LEGAL_PATH}/${kind}/edit`;

/** The document whose tab `pathname` is. */
export const adminLegalKindFromPath = (pathname: string): LegalDocumentKind =>
  pathname.replace(/\/+$/, "").endsWith("/privacy") ? "privacy" : "terms";

export const ADMIN_LEGAL_VERSION_STATUSES = [
  "upcoming",
  "effective",
  "archived",
] as const;

export type AdminLegalVersionsOrderBy = "effectiveAt" | "version";

/** The versions table: searchable, filtered by status, sorted by version or date. */
export const ADMIN_LEGAL_VERSIONS_TABLE: AdminTableContract<AdminLegalVersionsOrderBy> =
  {
    orderBy: ["version", "effectiveAt"],
    search: true,
    status: ADMIN_LEGAL_VERSION_STATUSES,
  };

export type AdminLegalVersionsSearch =
  AdminTableRouteSearch<AdminLegalVersionsOrderBy>;
type UncheckedAdminLegalVersionsSearch =
  UncheckedAdminTableSearch<AdminLegalVersionsOrderBy>;

/** The tab routes' `validateSearch`: it normalises rather than rejects. */
export const normalizeAdminLegalVersionsSearch = (
  input: UncheckedAdminLegalVersionsSearch,
): AdminLegalVersionsSearch =>
  normalizeAdminTableSearch(input, ADMIN_LEGAL_VERSIONS_TABLE);

/** The query string the table's controls read themselves out of. */
export const adminLegalVersionsSearchParams = (
  input: UncheckedAdminLegalVersionsSearch,
): URLSearchParams => adminTableSearchParams(input, ADMIN_LEGAL_VERSIONS_TABLE);

/** A query string one of those controls produced, back as route search. */
export const adminLegalVersionsSearchFrom = (
  nextSearch: string,
): AdminLegalVersionsSearch =>
  adminTableSearchFrom(nextSearch, ADMIN_LEGAL_VERSIONS_TABLE);
