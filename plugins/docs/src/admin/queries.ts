import { queryOptions } from "@tanstack/react-query";
import {
  adminBreadcrumb,
  requireAdminPermission,
} from "@vitnode/core/tanstack/admin";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { defineAdminRoute } from "@vitnode/core/tanstack/plugin-routes";
import { adminScopedQueryKey } from "@vitnode/core/views/admin/views/core/shared/admin-scope";

import type { DocSaveInput } from "@/api/types";

import { manifest } from "@/manifest.gen";
import { staffPermissions } from "@/staff-permissions";

const plugin = manifest.id;
const moduleName = "admin" as const;

export class DocsFailure extends Error {
  readonly reason: "conflict" | "denied" | "invalid" | "failed";
  constructor(status: number) {
    const reason =
      status === 409
        ? "conflict"
        : status === 403
          ? "denied"
          : status === 400
            ? "invalid"
            : "failed";
    super(reason);
    this.reason = reason;
  }
}

export const treeQuery = (adminId: number) =>
  queryOptions({
    queryKey: adminScopedQueryKey("docs", adminId, "tree"),
    queryFn: async () => {
      const response = await fetcher({
        plugin,
        module: moduleName,
        method: "get",
        path: "/tree",
        args: { query: {} },
      });
      if (response.status !== 200) throw new DocsFailure(response.status);
      return await response.json();
    },
    retry: false,
    staleTime: 10_000,
  });

export const historyQuery = (adminId: number, id: number) =>
  queryOptions({
    queryKey: adminScopedQueryKey("docs", adminId, "history", id),
    queryFn: async () => {
      const response = await fetcher({
        plugin,
        module: moduleName,
        method: "get",
        path: "/history",
        args: { query: { id: String(id) } },
      });
      if (response.status !== 200) throw new DocsFailure(response.status);
      return (await response.json()).items;
    },
    retry: false,
  });

export interface DocsRouteData {
  adminId: number;
  title: string;
}

export const adminDocsRoute = <TSearch = Record<string, never>>(
  name: "pages" | "sources",
) =>
  defineAdminRoute<DocsRouteData, TSearch>({
    load: async ({ context, t }) => {
      requireAdminPermission(
        context.adminAccess,
        staffPermissions.admin.pages.canView,
      );
      if (context.adminAccess.status !== "granted") throw new DocsFailure(403);
      const adminId = context.adminAccess.session.user.id;
      // Preserve the local retry surface when the manifest is unavailable.
      await context.queryClient
        .query(treeQuery(adminId))
        .catch(() => undefined);
      return { adminId, title: t("@vitnode/docs.admin.nav." + name) };
    },
    head: ({ loaderData }) => ({
      title: loaderData?.title,
      robots: "noindex, nofollow",
    }),
    breadcrumb: adminBreadcrumb({ segments: ["docs", name] }),
  });

export const savePage = async (body: DocSaveInput) => {
  const response = await fetcher({
    plugin,
    module: moduleName,
    method: "post",
    path: "/save",
    args: { body },
  });
  if (response.status !== 200) throw new DocsFailure(response.status);
  return await response.json();
};

export type Change = "delete" | "publish" | "unpublish";
export interface Revision {
  id: number;
  version: number;
}

export const changePage = async (action: Change, body: Revision) => {
  const response =
    action === "publish"
      ? await fetcher({
          plugin,
          module: moduleName,
          method: "post",
          path: "/publish",
          args: { body },
        })
      : action === "unpublish"
        ? await fetcher({
            plugin,
            module: moduleName,
            method: "post",
            path: "/unpublish",
            args: { body },
          })
        : await fetcher({
            plugin,
            module: moduleName,
            method: "post",
            path: "/delete",
            args: { body },
          });
  if (response.status !== 200) throw new DocsFailure(response.status);
  return await response.json();
};

export const reorder = async (items: (Revision & { position: number })[]) => {
  const response = await fetcher({
    plugin,
    module: moduleName,
    method: "post",
    path: "/reorder",
    args: { body: { items } },
  });
  if (response.status !== 200) throw new DocsFailure(response.status);
};
