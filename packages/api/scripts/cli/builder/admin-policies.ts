import type { LoadConfiguredPluginIds } from "../plugins/discover";
import type { ModuleImporter } from "../plugins/validate";

import { describeAdminRoutePolicyIssue } from "../../../src/lib/admin-route-policy";
import { isAdminApiPath } from "../../../src/lib/route-metadata";
import { ValidationError } from "../errors";
import { diagnosticTargets, loadPluginApi } from "../inspect/api-metadata";

export interface AdminPolicyCheckDeps {
  importModule?: ModuleImporter;
  loadIds?: LoadConfiguredPluginIds;
}

/**
 * The AdminCP contract over every configured plugin's build output, as the
 * production build checks it: each route under `/admin/` declares a policy,
 * and no handler bypasses one. A plugin that is not built is a problem too,
 * since its routes cannot be checked. Never calls a handler.
 */
export const collectAdminPolicyProblems = async (
  cwd: string,
  { importModule, loadIds }: AdminPolicyCheckDeps = {},
): Promise<string[]> => {
  const targets = await diagnosticTargets(cwd, undefined, loadIds);
  const problems: string[] = [];

  for (const target of targets.filter(entry => entry.configured)) {
    const load = await loadPluginApi(target.id, target.root, importModule);
    if (load.status !== "loaded") {
      if (load.status === "error")
        problems.push(`${target.id}: ${load.reason}`);
      continue;
    }

    for (const route of load.metadata.routes) {
      if (isAdminApiPath(route.path) && route.access === undefined) {
        problems.push(
          `${route.method} /${target.id}${route.path}: declares no AdminCP policy. Add adminStaffPermission, or adminAccess { kind: "root" | "session" | "custom" }.`,
        );
      }
    }
    for (const issue of load.metadata.policyIssues ?? []) {
      if (
        issue.problem === "undeclared" ||
        issue.problem === "unknown_permission"
      ) {
        continue;
      }
      problems.push(describeAdminRoutePolicyIssue(issue));
    }
  }

  return problems;
};

/**
 * Fails the build on any AdminCP policy problem. There is no bypass: an app
 * that builds would refuse to start with these routes anyway.
 *
 * @throws {ValidationError}
 */
export const assertAdminPoliciesForBuild = async (
  cwd: string,
  deps?: AdminPolicyCheckDeps,
): Promise<void> => {
  const problems = await collectAdminPolicyProblems(cwd, deps);
  if (problems.length === 0) return;

  throw new ValidationError(
    `${problems.length} AdminCP route problem${problems.length === 1 ? "" : "s"} - the build stopped.`,
    {
      details: problems,
      hint: "Run vitnode doctor for the full report, then give each route an AdminCP policy.",
    },
  );
};
