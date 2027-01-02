#!/usr/bin/env node
/**
 * Whether the app of a scenario with a `package` really keeps what was asked for
 * in a package of its own, which the browser test can't see. Reads the finished
 * code only:
 *
 *   node package-check.mjs <run folder> [--scenarios <file>]
 *
 * - `package`: a folder with its own named `package.json` holds it, by the
 *   pattern `package.main`, and another package of the app uses it by name.
 * - `independent`: none of its files import something outside that folder by a path
 *   or an alias such as `@/`.
 * - one for each later request, by the patterns in `package.later`: it was added
 *   to the package, not to the app.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";

const SKIPPED = new Set([
  ".git",
  ".next",
  ".output",
  ".turbo",
  ".vitnode",
  "build",
  "dist",
  "node_modules",
]);
const SOURCE = /\.(?:[cm]?[jt]sx?|sql|json)$/;

const walk = folder =>
  readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return SKIPPED.has(entry.name) ? [] : walk(path);

    return SOURCE.test(entry.name) ? [path] : [];
  });

const { positionals, values: options } = parseArgs({
  allowPositionals: true,
  options: { scenarios: { type: "string" } },
});
const run = resolve(positionals[0]);
const { scenario } = JSON.parse(readFileSync(join(run, "run.json"), "utf8"));
const wanted = JSON.parse(
  readFileSync(
    options.scenarios ?? new URL("./scenarios.json", import.meta.url),
    "utf8",
  ),
).scenarios[scenario].package;
if (!wanted) throw new Error(`The scenario ${scenario} asks for no package.`);
const pattern = source => new RegExp(source, "i");
const app = join(run, "app");
const files = walk(app);
const manifests = files
  .filter(path => path.endsWith("/package.json"))
  .map(path => ({
    folder: dirname(path),
    json: JSON.parse(readFileSync(path, "utf8")),
  }));
const dependenciesOf = ({ dependencies, devDependencies, peerDependencies }) =>
  Object.keys({ ...dependencies, ...devDependencies, ...peerDependencies });
/** The files of a package, without those of packages inside it. */
const filesOf = folder =>
  files.filter(
    path =>
      path.startsWith(`${folder}/`) &&
      !manifests.some(
        other =>
          other.folder !== folder &&
          other.folder.startsWith(`${folder}/`) &&
          path.startsWith(`${other.folder}/`),
      ),
  );
const read = path => readFileSync(path, "utf8");
const mentions = (paths, pattern) =>
  paths.some(path => pattern.test(read(path)));

const importsIn = paths =>
  paths
    .filter(path => /\.[cm]?[jt]sx?$/.test(path))
    .flatMap(path =>
      [
        ...read(path).matchAll(
          /(?:from\s*|import\s*\(?\s*|require\(\s*)["']([^"'\n]+)["']/g,
        ),
      ].map(([, target]) => ({ path, target })),
    );

const plugin = manifests
  .filter(
    ({ folder, json }) =>
      folder !== app &&
      json.name &&
      manifests.some(
        other =>
          other.json !== json &&
          (dependenciesOf(other.json).includes(json.name) ||
            importsIn(filesOf(other.folder)).some(
              ({ target }) =>
                target === json.name || target.startsWith(`${json.name}/`),
            )),
      ),
  )
  .map(({ folder, json }) => ({
    folder,
    name: json.name,
    sources: filesOf(folder).filter(path => !path.endsWith(".json")),
  }))
  .filter(({ sources }) => mentions(sources, pattern(wanted.main)))
  .sort((a, b) => b.sources.length - a.sources.length)
  .at(0);

const ALIAS = /^[@~#]\//;
const isInside = ({ path, target }) => {
  if (target.startsWith(".")) {
    return `${resolve(dirname(path), target)}/`.startsWith(`${plugin.folder}/`);
  }
  const name = target.replace(ALIAS, "").replace(/\.[cm]?[jt]sx?$/, "");

  return filesOf(plugin.folder).some(source =>
    ["src/", ""].some(base => {
      const start = `${plugin.folder}/${base}${name}`;

      return (
        source === start ||
        source.startsWith(`${start}.`) ||
        source.startsWith(`${start}/`)
      );
    }),
  );
};
const escaping = importsIn(plugin?.sources ?? [])
  .filter(({ target }) => /^\.{1,2}\//.test(target) || ALIAS.test(target))
  .filter(found => !isInside(found))
  .map(({ path, target }) => `${relative(app, path)} -> ${target}`);
const verdict = {
  checks: {
    package: plugin !== undefined,
    independent: plugin !== undefined && escaping.length === 0,
    ...Object.fromEntries(
      Object.entries(wanted.later).map(([turn, source]) => [
        turn,
        mentions(plugin?.sources ?? [], pattern(source)),
      ]),
    ),
  },
  escaping,
  plugin: plugin && {
    files: plugin.sources.length,
    folder: relative(app, plugin.folder),
    name: plugin.name,
  },
};
if (existsSync(run)) {
  writeFileSync(
    join(run, "package-check.json"),
    `${JSON.stringify(verdict, null, 2)}\n`,
  );
}
console.log(JSON.stringify(verdict, null, 2));
