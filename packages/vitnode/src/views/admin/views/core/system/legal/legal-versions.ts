import { DEFAULT_TABLE_PAGE_SIZE } from "@/components/table/url-state";

import type { AdminLegalVersion } from "./legal-admin-query";

export interface LegalVersionsQuery {
  first?: number;
  order?: "asc" | "desc";
  orderBy?: "effectiveAt" | "version";
  page?: number;
  search?: string;
  /** Comma-separated statuses; empty means every status. */
  status?: string;
}

/** How many members a version's announcement emails were queued for. */
export const legalRecipientsOf = ({
  deliveries,
}: Pick<AdminLegalVersion, "deliveries">) =>
  deliveries.accepted +
  deliveries.attempted +
  deliveries.failed +
  deliveries.queued +
  deliveries.skipped;

/**
 * One page of a document's versions for `ContentDataTable`: filtered by
 * status, searched by title or version number (`12` or `v12`), sorted
 * (newest version first by default) and paged. The overview already holds
 * every version, so this runs in the browser.
 */
export const selectLegalVersions = (
  versions: readonly AdminLegalVersion[],
  {
    first,
    order = "desc",
    orderBy = "version",
    page,
    search,
    status,
  }: LegalVersionsQuery,
) => {
  const statuses = new Set(status?.split(",").filter(Boolean));
  const term = search?.trim().toLowerCase() ?? "";
  const versionTerm = term.replace(/^v(?=\d+$)/, "");
  const sign = order === "asc" ? 1 : -1;

  const rows = versions
    .filter(version => statuses.size === 0 || statuses.has(version.status))
    .filter(
      version =>
        !term ||
        String(version.version) === versionTerm ||
        version.title.toLowerCase().includes(term),
    )
    .toSorted((a, b) => {
      const diff =
        orderBy === "version"
          ? a.version - b.version
          : Date.parse(a.effectiveAt) - Date.parse(b.effectiveAt);

      return diff * sign;
    });

  const pageSize = first ?? DEFAULT_TABLE_PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(Math.max(1, page ?? 1), totalPages);
  const edges = rows.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  return {
    edges,
    pageInfo: {
      count: edges.length,
      currentPage,
      endCursor: null,
      hasNextPage: currentPage < totalPages,
      hasPreviousPage: currentPage > 1,
      pageSize,
      startCursor: null,
      totalCount: rows.length,
      totalPages,
    },
  };
};
