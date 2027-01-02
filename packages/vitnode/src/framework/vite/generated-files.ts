import { existsSync, readdirSync, readFileSync } from "node:fs";
import { unlink } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";

/** The folder, relative to the app root, VitNode writes its registries into. */
export const GENERATED_DIR = join("src", "generated");

/** Every file VitNode writes into `src/generated`, by what it holds. */
export const GENERATED_FILES = {
  adminNav: "admin-nav.gen.ts",
  apiConfig: "api-config.gen.ts",
  apiRegistry: "api-registry.gen.ts",
  blocksRegistry: "blocks.gen.ts",
  contentRegistry: "content-registry.gen.ts",
  features: "features.gen.ts",
  featuresSchema: "features-schema.gen.ts",
  featuresSeed: "features-seed.gen.json",
  featuresView: "features-view.gen.ts",
  packageMessages: "package-messages.gen.ts",
  registry: "plugin-routes.gen.ts",
  server: "server.gen.ts",
} as const;

/**
 * Files VitNode used to write straight into `src`, and the file in
 * `src/generated` that holds their exports now.
 */
const LEGACY_FILES: Readonly<Record<string, string>> = {
  "admin-nav.gen.ts": GENERATED_FILES.adminNav,
  "api-registry.gen.ts": GENERATED_FILES.apiRegistry,
  "blocks.gen.ts": GENERATED_FILES.blocksRegistry,
  "content-modules.gen.ts": GENERATED_FILES.apiConfig,
  "content-registry.gen.ts": GENERATED_FILES.contentRegistry,
  "package-messages.gen.ts": GENERATED_FILES.packageMessages,
  "page-cache.gen.ts": GENERATED_FILES.server,
  "plugin-inventory.gen.ts": GENERATED_FILES.apiConfig,
  "plugin-route-manifest.gen.ts": "",
  "plugin-routes.gen.ts": GENERATED_FILES.registry,
  "sitemap-sources.gen.ts": GENERATED_FILES.server,
};

export const removeLegacyGeneratedFiles = async (
  appRoot: string,
): Promise<void> => {
  await Promise.all(
    Object.keys(LEGACY_FILES).map(async name => {
      const file = join(appRoot, "src", name);
      if (existsSync(file)) await unlink(file);
    }),
  );
};

const SOURCE_FILE = /\.[cm]?[jt]sx?$/;
const SPECIFIER = /(["'])((?:\.{1,2}\/|@\/)[^"'\n]*?)\1/g;
const SCRIPT_EXTENSION = /\.(?:[cm]?[jt]sx?)$/;

const sourceFilesIn = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === "generated" || entry.name === "node_modules"
        ? []
        : sourceFilesIn(path);
    }

    return SOURCE_FILE.test(entry.name) && !entry.name.includes(".gen.")
      ? [path]
      : [];
  });

const toPosix = (path: string): string => path.split(sep).join("/");

const targetOf = (
  srcDir: string,
  importer: string,
  specifier: string,
): string =>
  specifier.startsWith("@/")
    ? join(srcDir, specifier.slice(2))
    : resolve(dirname(importer), specifier);

/** The specifier that reaches `src/generated/<file>` from `importer`. */
const replacementFor = (
  srcDir: string,
  importer: string,
  specifier: string,
  file: string,
): string => {
  const extension = SCRIPT_EXTENSION.exec(specifier)?.[0] ?? "";
  const stem = `${file.replace(/\.ts$/, "")}${extension}`;
  if (specifier.startsWith("@/")) return `@/generated/${stem}`;
  const path = toPosix(
    relative(dirname(importer), join(srcDir, "generated", stem)),
  );

  return path.startsWith(".") ? path : `./${path}`;
};

/**
 * Fails with every import of a registry that has moved from `src/*.gen.ts`
 * to `src/generated/`, and the specifier to use instead - so an app upgraded
 * from an older VitNode is told what to change rather than that a module is
 * missing. Reads the app's own `src` only.
 *
 * @throws When any file under `src` still imports an old registry path.
 */
export const assertNoLegacyGeneratedImports = (
  appRoot: string,
  errorPrefix: string,
): void => {
  const srcDir = join(appRoot, "src");
  if (!existsSync(srcDir)) return;
  const legacyTargets = new Map(
    Object.entries(LEGACY_FILES)
      .filter(([, file]) => file !== "")
      .map(([name, file]) => [join(srcDir, name.replace(/\.ts$/, "")), file]),
  );
  const found: string[] = [];

  for (const importer of sourceFilesIn(srcDir)) {
    const lines = readFileSync(importer, "utf8").split("\n");
    lines.forEach((line, index) => {
      for (const [, , specifier] of line.matchAll(SPECIFIER)) {
        const target = targetOf(
          srcDir,
          importer,
          specifier.replace(SCRIPT_EXTENSION, ""),
        );
        const file = legacyTargets.get(target);
        if (file === undefined) continue;

        found.push(
          `  ${toPosix(relative(appRoot, importer))}:${String(index + 1)}  '${specifier}' -> '${replacementFor(srcDir, importer, specifier, file)}'`,
        );
      }
    });
  }

  if (found.length === 0) return;

  throw new Error(
    `${errorPrefix} VitNode writes its generated registries to src/generated/ now, and merged content-modules + plugin-inventory into api-config.gen.ts and page-cache + sitemap-sources into server.gen.ts. Update these imports:\n${found.join("\n")}`,
  );
};
