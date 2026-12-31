import type { PluginRequirement } from "../../lib/plugin-manifest";

import {
  isStrictVersion,
  isVersionRange,
  versionInRange,
} from "../../lib/updates/manifest";
import { API_PACKAGE, CORE_PLUGIN_ID } from "../plugin-routes/core";

export interface RequirementCheck extends PluginRequirement {
  installed: null | string;
  status: "compatible" | "incompatible" | "missing" | "unknown";
}

/**
 * An absent plugin differs from a registered one with no known version.
 * The caller supplies the inventory for the relevant registration.
 */
export const checkRequirements = (
  requirements: readonly PluginRequirement[],
  versions: ReadonlyMap<string, null | string>,
): RequirementCheck[] => {
  const checks = requirements.map(({ id, range }): RequirementCheck => {
    const installed = versions.get(id) ?? null;
    const result = { id, installed, range };
    if (!versions.has(id)) return { ...result, status: "missing" };

    if (
      !range ||
      !isVersionRange(range) ||
      !installed ||
      !isStrictVersion(installed)
    ) {
      return { ...result, status: "unknown" };
    }

    return {
      ...result,
      status: versionInRange(installed, range) ? "compatible" : "incompatible",
    };
  });

  // Plugin dependencies alone say nothing about the supported host.
  if (!checks.some(c => c.id === CORE_PLUGIN_ID || c.id === API_PACKAGE)) {
    checks.unshift({
      id: CORE_PLUGIN_ID,
      installed: versions.get(CORE_PLUGIN_ID) ?? null,
      range: null,
      status: "unknown",
    });
  }

  return checks;
};
