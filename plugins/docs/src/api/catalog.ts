import type { ContentDatabase } from "@vitnode/api/content/server";

import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import {
  docs_deployment,
  docs_publications,
  docs_redirects,
} from "@/database/pages";

import type { DocsApiOptions, DocItem } from "./types";

export const parent = (path: string) =>
  path.slice(0, Math.max(0, path.lastIndexOf("/")));
export const key = (path: string) => path.normalize("NFC").toLowerCase();

export const createCatalog = (options: DocsApiOptions) => {
  const source = options.source ?? "hybrid";
  const files = source === "admin" ? undefined : options.manifest;
  const manifest = {
    version: files?.version ?? "",
    paths: [...(files?.paths ?? [])],
    folders: [...(files?.folders ?? [])],
    closedFolders: [...(files?.closedFolders ?? [])],
  };
  const filePaths = new Set([...manifest.paths, ...manifest.folders].map(key));
  const folders = new Set(["", ...manifest.folders]);
  const closed = new Set(manifest.closedFolders);
  return {
    source,
    manifest,
    folders,
    blocked: (path: string) =>
      filePaths.has(key(path)) || closed.has(parent(path)),
    assertOpen: (path: string) => {
      if (source === "files")
        throw new HTTPException(403, { message: "docs.readonly" });
      if (closed.has(parent(path)))
        throw new HTTPException(409, { message: "docs.closed" });
      if (filePaths.has(key(path)))
        throw new HTTPException(409, { message: "docs.conflict" });
    },
  };
};

export type Catalog = ReturnType<typeof createCatalog>;

export const lockCatalog = async (tx: ContentDatabase) => {
  // Serialize URL reservations across the draft, live and retired URL tables.
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext('@vitnode/docs'), 1)`,
  );
};

export function deploymentConflicts(
  catalog: Catalog,
  entries: Pick<DocItem, "path" | "locale" | "kind">[],
  aliases: string[],
): string[] {
  const folders = new Set(
    entries
      .filter(item => item.kind === "folder")
      .map(item => item.locale + "/" + item.path),
  );
  const paths = entries
    .filter(item => {
      const folder = parent(item.path);
      return (
        catalog.blocked(item.path) ||
        !(
          catalog.folders.has(folder) || folders.has(item.locale + "/" + folder)
        )
      );
    })
    .map(item => item.path);
  return [...paths, ...aliases.filter(path => catalog.blocked(path))];
}

/**
 * Run before switching a hybrid deployment to the new manifest. No live
 * content is mutated. Pass activate at cutover to reject stale writers.
 * The deployment fails if an address has changed hands.
 * @throws Error listing the relative addresses that must be resolved first.
 */
export async function checkDocsDeployment(
  db: ContentDatabase,
  options: DocsApiOptions,
  { activate = false } = {},
) {
  const catalog = createCatalog(options);
  if (catalog.source !== "hybrid") return;
  await db.transaction(async tx => {
    await lockCatalog(tx);
    const entries = await tx
      .select({ item: docs_publications.metadata })
      .from(docs_publications);
    const aliases = await tx
      .select({ path: docs_redirects.path })
      .from(docs_redirects);
    const conflicts = deploymentConflicts(
      catalog,
      entries.map(row => row.item),
      aliases.map(row => row.path),
    );
    if (conflicts.length)
      throw new Error("Documentation URL conflicts: " + conflicts.join(", "));
    if (activate) {
      const { version } = catalog.manifest;
      if (!version) throw new Error("Missing documentation manifest version.");
      await tx
        .insert(docs_deployment)
        .values({ id: 1, version })
        .onConflictDoUpdate({ target: docs_deployment.id, set: { version } });
    }
  });
}
