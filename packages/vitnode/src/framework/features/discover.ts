import { resolveFeature } from "@vitnode/api/features/define";
import { listWhole } from "@vitnode/api/features/times";
import {
  exportsEntry,
  findFeaturePackages,
  importOutsidePackage,
} from "@vitnode/api/lib/feature-packages";
import { createJiti } from "jiti";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** The folder, relative to the app root, an app keeps its own features in. */
export const FEATURES_DIR = join("src", "features");

/** One feature of an app: `src/features/<name>`, or a package it depends on. */
export interface AppFeature {
  definition: ReturnType<typeof resolveFeature>;
  /** Whether it has its own `page.tsx`; without one it gets the built-in page. */
  hasPage: boolean;
  /** What `src/generated` imports its files by, without `/server` or `/page`. */
  importPath: string;
  name: string;
  /** The tables the page reads, so they load before it renders. */
  reads: string[];
}

const PAGE_FILE = "page.tsx";
const SERVER_FILE = "server.ts";

const USED_TABLES = /(?:const|let)\s*\{([^}]*)\}\s*=\s*useFeature\s*\(/g;
const SERVER_IMPORT = /^\s*import\s+(?!type\b)[^;]*?from\s*["']\.\/server["']/m;
const DEFAULT_EXPORT = /export\s+(?:default\b|\{[^}]*\bas\s+default\b)/;

/** The tables `page.tsx` takes from `useFeature`, or none when it can't tell. */
export const tablesReadBy = (
  source: string,
  tables: readonly string[],
): string[] => {
  const names = new Set(
    [...source.matchAll(USED_TABLES)].flatMap(([, taken]) =>
      taken.split(",").map(name => name.split(":")[0]?.trim() ?? ""),
    ),
  );

  return tables.filter(table => names.has(table));
};

/** The tables the built-in page lists: what people add to directly, and each member's own rows. */
const builtInReads = (definition: AppFeature["definition"]): string[] =>
  [...definition.tables.values()]
    .filter(
      ({ columns, name, read }) =>
        // A whole table on another page is not on this one.
        !listWhole(definition.pages, name) &&
        (!["everyone", "member"].includes(read.by) ||
          Object.values(columns).every(
            column => column.kind !== "ref" || column.optional === true,
          )),
    )
    .map(table => table.name);

/** Whether a feature only takes messages for the staff, as a contact form does. */
const isInbox = ({ tables }: AppFeature["definition"]): boolean =>
  [...tables.values()].every(
    ({ guests, read }) => guests && ["owner", "staff"].includes(read.by),
  );

/** Where a feature's files are, before they are read. */
interface FeatureSource {
  dir: string;
  importPath: string;
  isPackage: boolean;
  /** The folder as messages name it. */
  label: string;
  name: string;
}

const featureSources = (appRoot: string): FeatureSource[] => {
  const dir = join(appRoot, FEATURES_DIR);
  const own = existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true })
        .filter(entry => entry.isDirectory() && !entry.name.startsWith("."))
        .map(({ name }) => ({
          dir: join(dir, name),
          importPath: `../features/${name}`,
          isPackage: false,
          label: `src/features/${name}`,
          name,
        }))
    : [];
  const packages = findFeaturePackages(appRoot).map(
    ({ packageName, ...found }) => ({
      ...found,
      importPath: packageName,
      isPackage: true,
    }),
  );

  return [...own, ...packages].sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
};

const assertOneOfEach = (sources: readonly FeatureSource[]): void => {
  sources.forEach((source, index) => {
    const same = sources[index + 1];
    if (same?.name !== source.name) return;

    throw new Error(
      `Two features are called "${source.name}", and both would be at /${source.name}: ${source.label} and ${same.label}. Rename or remove one.`,
    );
  });
};

/** What keeps a package from working on another site, or its files from being found. */
const assertPackageWorks = (
  { dir, importPath, label }: FeatureSource,
  entries: readonly string[],
): void => {
  const outside = importOutsidePackage(dir);
  if (outside !== undefined) {
    throw new Error(
      `${label}/${outside.file}: imports "${outside.specifier}" from the app around it, which other sites don't have. Copy what it needs into ${label}, or import it from a package.`,
    );
  }
  const hidden = entries.find(entry => !exportsEntry(dir, entry));
  if (hidden !== undefined) {
    throw new Error(
      `${label}/package.json: "exports" of ${importPath} has no "./${hidden}". Add it, with the file it is.`,
    );
  }
};

/**
 * Reads and checks every feature of an app: the folders of its `src/features`,
 * and the dependencies whose `package.json` has `vitnode.feature`.
 *
 * @throws When a folder has no `server.ts`, when a declaration can't work, when
 * two features have one name, when a package imports from the app around it, or
 * when a page would pull server code into the browser. Each error names the
 * file and the fix.
 */
export const discoverFeatures = async (
  appRoot: string,
): Promise<AppFeature[]> => {
  const sources = featureSources(appRoot);
  if (sources.length === 0) return [];
  if (!existsSync(join(appRoot, "src", "vitnode.api.config.ts"))) {
    throw new Error(
      `${sources[0].label}: this app doesn't serve its own API (no src/vitnode.api.config.ts), so nothing would run the feature's ${SERVER_FILE}. Make it a plugin with its own API instead: bun create vitnode-app --plugin ${sources[0].name}.`,
    );
  }
  assertOneOfEach(sources);
  const jiti = createJiti(pathToFileURL(join(appRoot, "package.json")).href, {
    alias: { "@/": `${join(appRoot, "src")}/` },
    interopDefault: false,
    moduleCache: false,
  });

  const features = await Promise.all(
    sources.map(async (found): Promise<AppFeature> => {
      const { dir, importPath, isPackage, label, name } = found;
      const server = join(dir, SERVER_FILE);
      const page = join(dir, PAGE_FILE);
      if (!existsSync(server)) {
        throw new Error(
          `${label}: needs a ${SERVER_FILE} that exports defineFeature({ … }). ${isPackage ? "Add it, or remove the package from this app's dependencies" : `Run \`vitnode g feature ${name}\` for a working start, or delete the folder`}.`,
        );
      }
      const source = existsSync(page) ? readFileSync(page, "utf8") : null;
      if (isPackage) {
        assertPackageWorks(
          found,
          source === null ? ["server"] : ["server", "page"],
        );
      }

      const definition = resolveFeature(
        name,
        (await jiti.import<{ default?: unknown }>(server)).default,
        `${label}/${SERVER_FILE}`,
      );
      if (source !== null && SERVER_IMPORT.test(source)) {
        throw new Error(
          `${label}/${PAGE_FILE}: importing "./server" puts server code in the browser. Remove the import: useFeature("${name}") already gives the page its tables and their types.`,
        );
      }
      if (source !== null && !DEFAULT_EXPORT.test(source)) {
        throw new Error(
          `${label}/${PAGE_FILE}: needs a default export, the page itself, e.g. \`export default function Page() { … }\`.`,
        );
      }

      const tables = [...definition.tables.keys()];

      return {
        definition,
        hasPage: source !== null,
        importPath,
        name,
        reads:
          source === null
            ? builtInReads(definition)
            : tablesReadBy(source, tables),
      };
    }),
  );

  // The order of the site's menu: what it is about, then the way to write to it.
  return [
    ...features.filter(({ definition }) => !isInbox(definition)),
    ...features.filter(({ definition }) => isInbox(definition)),
  ];
};
