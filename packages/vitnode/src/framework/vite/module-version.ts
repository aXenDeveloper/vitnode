import { statSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

/** The fields of a `Stats` this needs, so a caller may pass a `Stats` or a test may not. */
export interface ModuleFileVersionSource {
  mtimeMs: number;
  size: number;
}

export const moduleFileVersion = ({
  mtimeMs,
  size,
}: ModuleFileVersionSource): string => `${size}-${mtimeMs}`;

/**
 * A file's URL, carrying a version Node's module cache will treat as new when
 * the file changes and as familiar when it has not.
 *
 * `searchParams.set` rather than string concatenation, so a path that already
 * contains a `?` or a `#` - or one whose name needs percent-encoding - is
 * handled by the URL parser instead of by this function.
 */
export const versionedModuleUrl = (
  file: string,
  version: ModuleFileVersionSource,
): string => {
  const url = pathToFileURL(file);

  url.searchParams.set("v", moduleFileVersion(version));

  return url.href;
};

const require = createRequire(import.meta.url);

/**
 * Imports a module file as it is on disk now, not as it was the first time.
 *
 * Node keys its ESM cache by URL, so the version in the query is enough there.
 * Bun ignores the query and keys by path, so without the eviction a dev server
 * on Bun keeps the module it loaded first - a rebuilt `routes.js` would still
 * be read with the pages it declared before the rebuild.
 */
export const importFreshModule = async (file: string): Promise<unknown> => {
  delete require.cache[file];

  return (await import(versionedModuleUrl(file, statSync(file)))) as unknown;
};
