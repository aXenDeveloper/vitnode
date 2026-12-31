import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import type { ProjectInspection } from "../project/context";

import {
  findCalls,
  getProperty,
  objectArgument,
  parseSource,
  stringValue,
} from "../generate/ast";
import { LOCKFILES } from "../project/package-manager";
import { findDrizzleConfig } from "../project/project";
import { SKILLS_LOCK_PATH } from "../skills/catalog";
import { readSkillsLock } from "../skills/lock-file";
import { toDisplayPath } from "../ui/format";

export interface Fingerprint {
  /** `null`: the file isn't there. */
  digest: null | string;
  path: string;
}

export const digestOfText = (value: Buffer | string): string =>
  `sha256-${createHash("sha256").update(value).digest("hex")}`;

/** A file's digest, or one over every file of a folder. `null` when missing. */
export const digestOfPath = (root: string, path: string): null | string => {
  const absolute = join(root, path);
  const stats = statSync(absolute, { throwIfNoEntry: false });
  if (stats === undefined) return null;
  if (!stats.isDirectory()) return digestOfText(readFileSync(absolute));
  const hash = createHash("sha256");
  for (const entry of readdirSync(absolute, { recursive: true })
    .map(name => toDisplayPath(String(name)))
    .sort()) {
    const file = join(absolute, entry);
    if (!statSync(file).isFile()) continue;
    hash.update(`${entry}\0`).update(readFileSync(file)).update("\0");
  }

  return `sha256-${hash.digest("hex")}`;
};

/** The migrations folder of the app that owns the database, or `null`. */
export const migrationsPathOf = ({
  context,
  root,
}: ProjectInspection): null | string => {
  const app = context.paths.database;
  const config = app === null ? null : findDrizzleConfig(join(root, app));
  if (app === null || config === null) return null;
  let out: null | string = null;
  try {
    const { program } = parseSource(config, readFileSync(config, "utf8"));
    const [call] = findCalls(program, "defineVitNodeDrizzleConfig");
    const options = call === undefined ? null : objectArgument(call);
    out = options === null ? null : stringValue(getProperty(options, "out"));
  } catch {
    // The default below is what a generated app uses.
  }

  return toDisplayPath(join(app, out ?? "migrations")).replace(/\/$/, "");
};

/** The names of the migrations in a folder, oldest first. */
export const listMigrations = (root: string, path: null | string): string[] => {
  const folder = path === null ? null : join(root, path);

  return folder !== null && existsSync(folder)
    ? readdirSync(folder, { withFileTypes: true })
        .filter(entry => entry.isDirectory())
        .map(({ name }) => name)
        .sort()
    : [];
};

/** Every folder of the project with a `package.json` VitNode looks at. */
export const projectFolders = ({ context }: ProjectInspection): string[] =>
  [
    ...new Set([
      ".",
      ...context.apps.map(({ path }) => path),
      ...context.plugins.flatMap(({ path }) => (path === null ? [] : [path])),
      ...context.packages.flatMap(({ declared }) =>
        declared.map(({ path }) => path),
      ),
    ]),
  ].sort();

const inside = (folder: string, file: string) =>
  folder === "." ? file : `${folder}/${file}`;

/**
 * Digests of every file a plan was made from. When one of them changes, the
 * plan no longer describes this project.
 */
export const readFingerprints = (
  inspection: ProjectInspection,
): Fingerprint[] => {
  const { context, root } = inspection;
  const folders = projectFolders(inspection);
  const lock = readSkillsLock(root);
  const migrations = migrationsPathOf(inspection);
  const paths = [
    ...folders.map(folder => inside(folder, "package.json")),
    ...folders.flatMap(folder =>
      LOCKFILES.map(([file]) => inside(folder, file)).filter(
        path => folder === "." || existsSync(join(root, path)),
      ),
    ),
    ".npmrc",
    "bunfig.toml",
    "pnpm-workspace.yaml",
    ...context.apps.flatMap(({ hasApi, hasWeb, path }) => [
      ...(hasApi ? [inside(path, "src/vitnode.api.config.ts")] : []),
      ...(hasWeb ? [inside(path, "src/vitnode.config.ts")] : []),
    ]),
    SKILLS_LOCK_PATH,
    ...Object.keys(lock?.files ?? {}),
    ...(lock?.instructions == null ? [] : [lock.instructions.path]),
    ...(migrations === null ? [] : [migrations]),
  ];

  return [...new Set(paths)]
    .sort()
    .map(path => ({ digest: digestOfPath(root, path), path }));
};
