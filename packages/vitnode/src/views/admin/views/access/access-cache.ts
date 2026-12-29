import type { Query, QueryClient } from "@tanstack/react-query";
import type { ContentAccessAdminResponse } from "@vitnode/api/content/access/schemas";

import { hashKey } from "@tanstack/react-query";

import { adminQueryRoot } from "@/views/admin/table/query";

/** The saved reports of one family, one entry per scope. */
const scopeReportsKey = (family: string) =>
  [...adminQueryRoot("access"), family, "scopes"] as const;

export const contentAccessScopeKey = (family: string, scopeId: string) =>
  [...scopeReportsKey(family), scopeId] as const;

/** Where a family's files are stored, which no rule changes. */
export const contentAccessFilesKey = (family: string) =>
  [...adminQueryRoot("access"), family, "files"] as const;

const previewsKey = (family: string) =>
  [...adminQueryRoot("access-preview"), family] as const;

/** The preview of one scope with `overrides`, as serialized JSON. */
export const contentAccessPreviewKey = (
  family: string,
  scopeId: string,
  overrides: string,
) => [...previewsKey(family), scopeId, overrides] as const;

const effectiveRoot = adminQueryRoot("access-effective");

export const contentAccessEffectiveKey = (
  pluginId: string,
  permissionModule: string,
  scopeIds: readonly string[],
) => [...effectiveRoot, pluginId, permissionModule, scopeIds] as const;

/**
 * Brings everything the AdminCP remembers about a family's access up to date
 * after its rules or its tree changed: a scope inherits from its ancestors, so
 * one change can reach any report, preview or effective notice. Requests still
 * in flight are dropped, so a late answer cannot bring the old rules back.
 * What nobody shows is removed, not just invalidated, so no dialog reopens on
 * it; what is on screen is fetched again. File counts and other families stay.
 * Effective notices do not say which family they read, so all of them go.
 *
 * Pass `saved` after a save: the server's answer becomes that scope's report.
 */
export const refreshContentAccess = async (
  queryClient: QueryClient,
  family: string,
  saved?: { response: ContentAccessAdminResponse; scopeId: string },
): Promise<void> => {
  const roots = [scopeReportsKey(family), previewsKey(family), effectiveRoot];
  await Promise.all(
    roots.map(async queryKey => {
      await queryClient.cancelQueries({ queryKey });
    }),
  );

  const savedKey = saved && contentAccessScopeKey(family, saved.scopeId);
  if (savedKey) queryClient.setQueryData(savedKey, saved.response);

  const savedHash = savedKey && hashKey(savedKey);
  const outdated = roots.map(queryKey => ({
    predicate: (query: Query) => query.queryHash !== savedHash,
    queryKey,
  }));
  for (const filters of outdated) {
    queryClient.removeQueries({ ...filters, type: "inactive" });
    // Not awaited: a save is done once its own answer is in place.
    void queryClient.invalidateQueries(filters);
  }
};
