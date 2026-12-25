import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import satisfies from "semver/functions/satisfies.js";
import minVersion from "semver/ranges/min-version.js";

import type { ResultIssue } from "../json/result";
import type { PackageJson } from "../project/packages";
import type { Inventory } from "./inventory";
import type { RangeEdit } from "./package-json";
import type { Resolution } from "./resolve";
import type { RegistryResult } from "./sources";

import { isOfficialPackage } from "../project/context";
import { findPackageDir, readPackageJson } from "../project/packages";
import { accepts, operatorOf, rangeFor, selectorKindOf } from "./ranges";

export interface UpgradeOperation extends RangeEdit {
  /** The `package.json`, relative to the project root. */
  path: string;
  /** Why the entry has to change. */
  reason: string;
}

const manifestPath = (folder: string) =>
  folder === "." ? "package.json" : `${folder}/package.json`;

interface RootManifest extends PackageJson {
  overrides?: Record<string, unknown>;
  pnpm?: { overrides?: Record<string, unknown> };
  resolutions?: Record<string, unknown>;
}

/** Version rules at the root that would win over what a package declares. */
const overriddenPackages = (root: string): string[] => {
  const manifest: null | RootManifest = readPackageJson(root);
  const names = [
    manifest?.overrides,
    manifest?.resolutions,
    manifest?.pnpm?.overrides,
  ].flatMap(rules => Object.keys(rules ?? {}));
  const workspace = join(root, "pnpm-workspace.yaml");
  if (existsSync(workspace)) {
    let inside = false;
    for (const line of readFileSync(workspace, "utf8").split(/\r?\n/)) {
      if (/^\S/.test(line)) inside = /^overrides\s*:/.test(line);
      else if (inside) names.push(line.trim());
    }
  }

  return [
    ...new Set(
      names.flatMap(name => /@vitnode\/[a-z0-9-]+/.exec(name)?.[0] ?? []),
    ),
  ];
};

/**
 * The exact `package.json` edits behind a resolution: the VitNode packages
 * that move, and direct dependencies their new versions can't work with.
 */
export const planOperations = ({
  inventory,
  registry,
  resolution,
  root,
}: {
  inventory: Inventory;
  registry: ReadonlyMap<string, RegistryResult>;
  resolution: Resolution;
  root: string;
}): { blockers: ResultIssue[]; operations: UpgradeOperation[] } => {
  const blockers: ResultIssue[] = [];
  const operations: UpgradeOperation[] = [];
  const targets = new Map<string, string>();
  for (const { id, status, target } of resolution.packages) {
    if (status === "available" && target !== null) targets.set(id, target);
  }

  for (const { declared, id, installed } of inventory.packages) {
    const target = targets.get(id);
    if (target === undefined) continue;
    const result = registry.get(id);
    const published =
      result?.status === "ok" ? Object.keys(result.versions) : [];
    const style = declared
      .map(({ range }) => operatorOf(range))
      .find(operator => operator !== null);
    /** What the entry would say, or itself when it already says that. */
    const nextOf = (range: string) =>
      rangeFor(range, target, published, style ?? "");
    for (const { field, path, range } of declared) {
      const now = installed.find(entry => entry.path === path)?.version;
      const kind = selectorKindOf(range);
      if (now === target && (kind !== "range" || accepts(range, target))) {
        continue;
      }
      if (field === "peerDependencies" && kind === "range") {
        // What a plugin asks of its host: widen it only when it must be.
        if (accepts(range, target)) continue;
      }
      if (kind === "unsupported") {
        blockers.push({
          code: "upgrade.selector_unsupported",
          details: [`${id}: ${range}`],
          message: `${manifestPath(path)} takes ${id} from somewhere VitNode can't update.`,
          nextStep: `Set that source to ${target} by hand, install, then create a new plan.`,
          path: manifestPath(path),
        });
        continue;
      }
      const next = nextOf(range);
      // The range is right and the folder still has another version. Either a
      // second entry there is to blame, or only an exact version can help.
      const culprit = declared.some(
        other =>
          other.path === path &&
          other.field !== field &&
          nextOf(other.range) !== other.range,
      );
      const to = next === range ? target : next;
      if (to === range || (next === range && culprit)) continue;
      operations.push({
        field,
        from: range,
        id,
        path: manifestPath(path),
        reason:
          kind === "tag"
            ? "A tag can point to another release tomorrow."
            : range.trim() === "" || range.trim() === "*"
              ? "This range doesn't install the target version."
              : `Update to ${target}.`,
        to,
      });
    }

    const metadata =
      result?.status === "ok" ? result.versions[target] : undefined;
    for (const [peer, needed] of Object.entries(
      metadata?.peerDependencies ?? {},
    )) {
      if (isOfficialPackage(peer)) continue;
      for (const path of new Set(declared.map(entry => entry.path))) {
        const manifest = readPackageJson(join(root, path));
        const dir = findPackageDir(join(root, path), peer);
        const version = dir === null ? null : readPackageJson(dir)?.version;
        for (const field of ["dependencies", "devDependencies"] as const) {
          const range = manifest?.[field]?.[peer];
          if (range === undefined) continue;
          const current = version ?? minVersion(range)?.version;
          if (current === undefined || satisfies(current, needed)) continue;
          const known = operations.some(
            entry =>
              entry.path === manifestPath(path) &&
              entry.field === field &&
              entry.id === peer,
          );
          if (known) continue;
          if (selectorKindOf(range) !== "range") {
            blockers.push({
              code: "upgrade.peer_unsatisfied",
              details: [`${id} ${target} needs ${peer} ${needed}.`],
              message: `${manifestPath(path)} has ${peer} ${current}, which is too old.`,
              nextStep: `Update ${peer} by hand, then create a new plan.`,
              path: manifestPath(path),
            });
            continue;
          }
          operations.push({
            field,
            from: range,
            id: peer,
            path: manifestPath(path),
            reason: `${id} ${target} needs ${peer} ${needed}, and ${current} is installed.`,
            to: needed,
          });
        }
      }
    }
  }

  const overridden = overriddenPackages(root).filter(id => targets.has(id));
  if (overridden.length > 0) {
    blockers.push({
      code: "upgrade.overridden",
      details: overridden,
      message: "The project overrides the versions of VitNode packages.",
      nextStep:
        "Remove or update those overrides by hand, install, then create a new plan.",
      path: "package.json",
    });
  }

  return {
    blockers,
    operations: operations.sort((a, b) => {
      const left = `${a.path}\n${a.id}\n${a.field}`;
      const right = `${b.path}\n${b.id}\n${b.field}`;

      return left < right ? -1 : 1;
    }),
  };
};
