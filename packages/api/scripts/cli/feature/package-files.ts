import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

import type { PackageManager } from "../project/package-manager";
import type { PackageJson } from "../project/packages";
import type { PluginFolder } from "./folders";

import {
  exportsEntry,
  packageImports,
} from "../../../src/lib/feature-packages";
import { ConfigError } from "../errors";
import { workspaceGlobs } from "../plugins/workspace";
import { findPackageDir, readPackageJson } from "../project/packages";

export const PACKAGE_PREFIX = "vitnode-plugin-";
/** What every feature is written with, whether its imports say so or not. */
const ALWAYS_PEERS = ["@vitnode/api", "@vitnode/core", "react"];
const FEATURE_NAME = /^[a-z][a-z\d]*(?:-[a-z\d]+)*$/;

/** Writes a changed `package.json`, indented as it was. */
export const writeManifest = (dir: string, manifest: object): void => {
  const file = join(dir, "package.json");
  const indent = existsSync(file)
    ? (/^\{\s*?\n([ \t]+)/.exec(readFileSync(file, "utf8"))?.[1] ?? 2)
    : 2;
  writeFileSync(file, `${JSON.stringify(manifest, null, indent)}\n`);
};

export const sortedByName = (
  entries: Record<string, string>,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(entries).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );

/** The range the app asks for, as another site can use it too. */
const rangeOf = (root: string, name: string, range = ""): string => {
  if (/^[\^~<>]/.test(range)) return range;
  const dir = findPackageDir(root, name);
  const version = dir === null ? null : readPackageJson(dir)?.version;

  return version == null ? "*" : `^${version}`;
};

const packageNameIn = (specifier: string): string =>
  specifier
    .split("/")
    .slice(0, specifier.startsWith("@") ? 2 : 1)
    .join("/");

/** The app's packages that the feature is written with, and their ranges. */
const peersOf = (
  root: string,
  app: PackageJson,
  dir: string,
): Record<string, string> => {
  const available = { ...app.devDependencies, ...app.dependencies };
  const names = [
    ...ALWAYS_PEERS,
    ...packageImports(dir)
      .map(({ specifier }) => packageNameIn(specifier))
      .filter(name => name in available),
  ];
  // pnpm gives a package only what it lists, and TypeScript checks its sources.
  const types = names
    .map(name => `@types/${name}`)
    .filter(name => name in available);

  return sortedByName(
    Object.fromEntries(
      [...new Set([...names, ...types])].map(name => [
        name,
        rangeOf(root, name, available[name]),
      ]),
    ),
  );
};

const readmeOf = (
  name: string,
  packageName: string,
): string => `# ${packageName}

A feature for [VitNode](https://vitnode.com) sites, with its own tables, rules and page at \`/${name}\`.

## Use it on another site

Copy this folder into \`plugins/\` of the site. Or publish it with \`npm publish\`, and add \`${packageName}\` to the site's dependencies.

Then create its tables:

\`\`\`sh
npm run db:prepare
\`\`\`

They start with the sample rows under \`seed\` in \`server.ts\`. Delete those lines first to start with empty tables.
`;

/** Makes the folder a package, or adds what the sources need by now. */
export const writePackage = (
  root: string,
  app: PackageJson,
  { dir, isPackage, label, name }: PluginFolder,
): boolean => {
  const hasPage = existsSync(join(dir, "page.tsx"));
  const peers = peersOf(root, app, dir);

  if (!isPackage) {
    if (!FEATURE_NAME.test(name)) {
      throw new ConfigError(
        `${label}: the folder is the page's URL, so name it with lowercase letters, digits and single dashes, like "site-notes".`,
      );
    }
    const packageName = `${PACKAGE_PREFIX}${name}`;
    writeManifest(dir, {
      name: packageName,
      version: "0.1.0",
      description: `A VitNode feature at /${name}.`,
      type: "module",
      exports: {
        "./package.json": "./package.json",
        "./server": "./server.ts",
        ...(hasPage ? { "./page": "./page.tsx" } : {}),
      },
      peerDependencies: peers,
      vitnode: { feature: name },
    });
    const readme = join(dir, "README.md");
    if (!existsSync(readme)) writeFileSync(readme, readmeOf(name, packageName));

    return true;
  }

  const manifest = readPackageJson(dir);
  if (manifest === null) return false;
  const known = {
    ...manifest.devDependencies,
    ...manifest.peerDependencies,
    ...manifest.dependencies,
  };
  const missing = Object.entries(peers).filter(([peer]) => !(peer in known));
  const lacksPage = hasPage && !exportsEntry(dir, "page");
  if (missing.length === 0 && !lacksPage) return false;
  writeManifest(dir, {
    ...manifest,
    ...(lacksPage
      ? {
          exports: {
            ...(manifest.exports as object),
            "./page": "./page.tsx",
          },
        }
      : {}),
    peerDependencies: sortedByName({
      ...manifest.peerDependencies,
      ...Object.fromEntries(missing),
    }),
  });

  return true;
};

const addPnpmGlob = (file: string, glob: string): void => {
  const source = existsSync(file) ? readFileSync(file, "utf8") : "";
  const item = `packages:\n  - '${glob}'\n`;
  const list =
    /^packages[ \t]*:[ \t]*(?:\[[ \t]*\])?[ \t]*(?:#.*)?(?:\r?\n|$)/m;
  writeFileSync(
    file,
    list.test(source)
      ? source.replace(list, () => item)
      : `${item}${source === "" ? "" : `\n${source}`}`,
  );
};

/**
 * Bun gives a project that becomes a workspace another `node_modules` layout,
 * without the packages the app uses and doesn't list. It keeps the one it has.
 */
const keepBunLayout = (root: string): void => {
  const file = join(root, "bunfig.toml");
  const source = existsSync(file) ? readFileSync(file, "utf8") : "";
  if (
    /^\s*linker\s*=/m.test(source) ||
    existsSync(join(root, "node_modules", ".bun"))
  ) {
    return;
  }
  const setting = '[install]\nlinker = "hoisted"\n';
  const table = /^\[install\][ \t]*(?:#.*)?(?:\r?\n|$)/m;
  writeFileSync(
    file,
    table.test(source)
      ? source.replace(table, () => setting)
      : `${source === "" ? "" : `${source.trimEnd()}\n\n`}${setting}`,
  );
};

/** Makes sure that `plugins` holds packages of the workspace. */
export const addToWorkspace = (
  workspace: string,
  parent: string,
  packageManager: PackageManager,
): void => {
  const folder = relative(workspace, join(parent, "plugins")).replaceAll(
    sep,
    "/",
  );
  const isCovered = workspaceGlobs(workspace).some(glob =>
    glob.replace(/^\.\//, "").startsWith(`${folder}/*`),
  );
  if (isCovered) return;
  const glob = `${folder}/*`;
  if (packageManager === "pnpm") {
    addPnpmGlob(join(workspace, "pnpm-workspace.yaml"), glob);

    return;
  }
  const manifest = readPackageJson(workspace) ?? {};
  const { workspaces } = manifest;
  if (packageManager === "bun" && workspaces === undefined) {
    keepBunLayout(workspace);
  }
  writeManifest(workspace, {
    ...manifest,
    workspaces:
      workspaces === undefined || Array.isArray(workspaces)
        ? [...(workspaces ?? []), glob]
        : { ...workspaces, packages: [...(workspaces.packages ?? []), glob] },
  });
};
