import { createJiti } from "jiti";
import { createRequire } from "node:module";
import { join } from "node:path";

import {
  featureFolders,
  foldersWithFeature,
  pluginFolders,
  pluginParents,
} from "./folders";

/** Where `create-vitnode-app` keeps the features while it fills the site. */
const ASIDE = [".vitnode/features", ".vitnode/plugins"];

interface DeclaredTable {
  columns?: Record<string, { kind?: string }>;
  seed?: readonly Record<string, unknown>[];
}

/** The names that `by:` and `member()` columns give in the starting rows of one feature. */
export const authorsOf = (feature: unknown): string[] => {
  const { tables = {} } = (feature ?? {}) as {
    tables?: Record<string, DeclaredTable>;
  };

  return Object.values(tables)
    .flatMap(({ columns = {}, seed = [] }) => {
      const named = [
        ...("by" in columns ? [] : ["by"]),
        ...Object.keys(columns).filter(key => columns[key].kind === "member"),
      ];

      return seed.flatMap(row => named.map(key => row[key]));
    })
    .filter(name => typeof name === "string");
};

const FEATURE_API = "@vitnode/api/feature";

/** In a workspace a folder that is no package yet can't find it by itself. */
const featureApiOf = (root: string): Record<string, string> => {
  try {
    return {
      [FEATURE_API]: createRequire(join(root, "package.json")).resolve(
        FEATURE_API,
      ),
    };
  } catch {
    return {};
  }
};

/**
 * Who wrote the starting rows of the app's features, by name, so that they can
 * have accounts before the rows are added. A feature that can't be read is for
 * `vitnode check` to report.
 */
export const findStartingAuthors = async (root: string): Promise<string[]> => {
  const aside = pluginParents(root).flatMap(parent =>
    ASIDE.flatMap(folder => foldersWithFeature(join(parent, folder))),
  );
  const files = [
    ...new Set([
      ...featureFolders(root).values(),
      ...pluginFolders(root).map(({ dir }) => dir),
      ...aside.map(([, dir]) => dir),
    ]),
  ].map(dir => join(dir, "server.ts"));
  const jiti = createJiti(import.meta.url, { alias: featureApiOf(root) });
  const found = await Promise.all(
    files.map(async file => {
      try {
        return authorsOf(await jiti.import(file, { default: true }));
      } catch {
        return [];
      }
    }),
  );

  return [...new Set(found.flat())];
};
