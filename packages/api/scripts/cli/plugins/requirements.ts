import type { PluginRequirement } from "../../../src/lib/plugin-manifest";
import type { PackageJson } from "../project/packages";

import {
  API_PACKAGE,
  CORE_PLUGIN_ID,
} from "../../../src/framework/plugin-routes/core";
import {
  isPackageId,
  isStrictVersion,
  isVersionRange,
} from "../../../src/lib/updates/manifest";
import { findPackageDir, readPackageJson } from "../project/packages";

export const installedVersion = (root: string, id: string): null | string => {
  const dir = findPackageDir(root, id);
  const version = dir && readPackageJson(dir)?.version;

  return version && isStrictVersion(version) ? version : null;
};

// Match npm's published workspace ranges. Never copy a path or git URL
// (possibly containing credentials) into the browser-visible manifest.
const publicRange = (
  root: string,
  id: string,
  spec: unknown,
): null | string => {
  if (typeof spec !== "string") return null;
  let range = spec.trim();
  if (range.startsWith("workspace:")) {
    range = range.slice("workspace:".length);
    if (range === "*" || range === "^" || range === "~") {
      const version = installedVersion(root, id);
      if (!version) return null;

      return range === "*" ? version : range + version;
    }
  }

  return isVersionRange(range) ? range : null;
};

export const pluginRequirements = (
  root: string,
  pkg: PackageJson,
): PluginRequirement[] => {
  const result: PluginRequirement[] = [];
  for (const id of [CORE_PLUGIN_ID, API_PACKAGE]) {
    const spec = pkg.dependencies?.[id] ?? pkg.peerDependencies?.[id];
    if (spec !== undefined) {
      result.push({ id, range: publicRange(root, id, spec) });
    }
  }

  const plugins = pkg.vitnode?.requiresPlugins;
  if (plugins === undefined) return result;
  if (!plugins || typeof plugins !== "object" || Array.isArray(plugins)) {
    throw new Error("vitnode.requiresPlugins must map plugin ids to ranges.");
  }

  for (const [id, spec] of Object.entries(plugins)) {
    if (
      !isPackageId(id) ||
      id === pkg.name ||
      id === CORE_PLUGIN_ID ||
      id === API_PACKAGE
    ) {
      throw new Error("Invalid plugin id in vitnode.requiresPlugins.");
    }
    result.push({ id, range: publicRange(root, id, spec) });
  }

  return result;
};
