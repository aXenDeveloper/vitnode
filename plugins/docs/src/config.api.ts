import type { ApiPluginContract } from "@vitnode/api/lib/plugin";

import { buildApiPlugin } from "@vitnode/api/lib/plugin";

import type { DocsApiOptions } from "@/api/types";

import { createCatalog } from "@/api/catalog";
import { adminModule } from "@/api/modules/admin/admin.module";
import { docsModule } from "@/api/modules/docs/docs.module";
import { manifest } from "@/manifest.gen";
import { staffPermissions } from "@/staff-permissions";

export { checkDocsDeployment } from "@/api/catalog";
export type { DocsApiOptions, DocsManifest } from "@/api/types";

/**
 * Register the documentation API and AdminCP staff permissions. Use the same
 * source and server-generated manifest in the web and standalone API apps.
 * @example
 * ```ts
 * const plugin = docsApiPlugin({ source: "admin" });
 * ```
 */
export const docsApiPlugin = (options: DocsApiOptions = {}) => {
  const catalog = createCatalog(options);
  return buildApiPlugin({
    manifest,
    modules: [adminModule(catalog), docsModule(catalog)],
    permissionStaff: staffPermissions,
  });
};

/** Typed public and AdminCP fetcher endpoints for the generated registry. */
export type VitNodeApiPlugin = ApiPluginContract<
  ReturnType<typeof docsApiPlugin>
>;
