import { relative } from "node:path";

import type { ResultCollector } from "../json/result";
import type { CheckCode, PluginCheck } from "./validate";

import { findProjectRoot } from "../project/roots";
import { toDisplayPath } from "../ui/format";
import { CHECK_CODES } from "./validate";

/** One plugin and what its checks found. */
export interface PluginReport {
  checks: PluginCheck[];
  configured: boolean;
  id: string;
  /** Absolute, or `null` when the plugin is configured but not installed. */
  root: null | string;
}

/**
 * `blocked`: an earlier check failed, so this one could not run.
 * `notApplicable`: the plugin has nothing this check looks at.
 */
export type CheckOutcome =
  | "blocked"
  | "failed"
  | "notApplicable"
  | "passed"
  | "warning";

export const outcomeOf = ({ blockedBy, status }: PluginCheck): CheckOutcome => {
  if (status === "skipped") {
    return blockedBy === undefined ? "notApplicable" : "blocked";
  }

  return status === "error" ? "failed" : status === "ok" ? "passed" : status;
};

export interface CheckTotals {
  blocked: number;
  failed: number;
  notApplicable: number;
  passed: number;
  warning: number;
}

export const countChecks = (reports: readonly PluginReport[]): CheckTotals => {
  const totals: CheckTotals = {
    blocked: 0,
    failed: 0,
    notApplicable: 0,
    passed: 0,
    warning: 0,
  };
  for (const { checks } of reports) {
    for (const check of checks) totals[outcomeOf(check)] += 1;
  }

  return totals;
};

/** The check of a plugin the app lists but `node_modules` does not hold. */
export const notInstalledCheck = (id: string): PluginCheck => ({
  details: [
    `${id} is configured but not installed - run your package manager's install.`,
  ],
  name: "Package",
  status: "error",
});

/** Paths in results are relative to the project, wherever the command ran. */
export const projectPath = (cwd: string, path: null | string): null | string =>
  path === null
    ? null
    : toDisplayPath(relative(findProjectRoot(cwd) ?? cwd, path)) || ".";

export interface PluginCheckResult {
  /** The code of the failed check that blocked this one. */
  blockedBy?: CheckCode;
  code: CheckCode;
  outcome: CheckOutcome;
  summary?: string;
}

const codeOfName = (name: string | undefined): CheckCode | undefined =>
  name !== undefined && Object.hasOwn(CHECK_CODES, name)
    ? CHECK_CODES[name as keyof typeof CHECK_CODES]
    : undefined;

/**
 * Puts checks into a `--json` result: every outcome in `data`, and the details
 * of each failure and warning in `errors` and `warnings` under
 * `<area>.<check>`.
 */
export const collectChecks = (
  result: ResultCollector,
  area: "doctor" | "plugin",
  cwd: string,
  reports: readonly PluginReport[],
): {
  checks: PluginCheckResult[];
  configured: boolean;
  id: string;
  path: null | string;
}[] =>
  reports.map(({ checks, configured, id, root }) => {
    const path = projectPath(cwd, root);
    for (const check of checks) {
      if (check.status !== "error" && check.status !== "warning") continue;
      const failed = check.status === "error";
      result[failed ? "error" : "warn"]({
        code: `${area}.${CHECK_CODES[check.name]}`,
        message: `${id}: ${check.name} ${failed ? "failed" : "has a warning"}.`,
        ...(check.details.length > 0 ? { details: check.details } : {}),
        ...(path === null ? {} : { path }),
        plugin: id,
      });
    }

    return {
      id,
      path,
      configured,
      checks: checks.map(check => {
        const blockedBy = codeOfName(check.blockedBy);

        return {
          code: CHECK_CODES[check.name],
          outcome: outcomeOf(check),
          ...(check.summary ? { summary: check.summary } : {}),
          ...(blockedBy === undefined ? {} : { blockedBy }),
        };
      }),
    };
  });
