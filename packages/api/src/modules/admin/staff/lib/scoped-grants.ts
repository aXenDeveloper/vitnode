import type { Context } from "hono";

import { HTTPException } from "hono/http-exception";

import type {
  PermissionsStaffArgs,
  PermissionStaffType,
} from "@/lib/permission-staff";

import { findModerationScope } from "@/lib/moderation/registry";
import { isModerationResourceId } from "@/lib/moderation/scopes";
import {
  staffPermissionIndex,
  staffPermissionKey,
  staffScopeCovers,
} from "@/lib/staff-permission";

export type StaffGrantIssue =
  | { dependency: string; key: string; type: "dependency_scope" }
  | { expected: string; key: string; type: "wrong_family" }
  | { ids: string[]; key: string; type: "invalid_resource" }
  | { ids: string[]; key: string; type: "unknown_resource" }
  | { key: string; type: "empty_selection" }
  | { key: string; type: "missing_scope" }
  | { key: string; type: "unexpected_scope" };

export class StaffGrantValidationError extends HTTPException {
  constructor(issues: StaffGrantIssue[]) {
    super(400, {
      message: "The submitted permissions are not valid.",
      res: Response.json(
        { error: "invalid_permissions", issues },
        { status: 400 },
      ),
    });
    this.issues = issues;
  }

  readonly issues: StaffGrantIssue[];
}

export const sanitizeStaffGrants = async (
  c: Context,
  {
    permissions,
    type,
  }: { permissions: PermissionsStaffArgs[]; type: PermissionStaffType },
): Promise<PermissionsStaffArgs[]> => {
  const index = staffPermissionIndex(c.get("core").permissionStaff, type);
  const registry = c.get("core").moderation;
  const issues: StaffGrantIssue[] = [];

  const granted = new Map<string, PermissionsStaffArgs>();
  for (const permission of permissions) {
    const key = staffPermissionKey(permission);
    const entry = index.get(key);
    if (!entry || granted.has(key)) continue;

    const base = {
      module: permission.module,
      permission: permission.permission,
      plugin: permission.plugin,
    };

    if (!entry.scope) {
      if (permission.scope) issues.push({ key, type: "unexpected_scope" });
      granted.set(key, base);
      continue;
    }

    const scope = permission.scope;
    if (!scope) {
      issues.push({ key, type: "missing_scope" });
      continue;
    }
    if (scope.family !== entry.scope) {
      issues.push({ expected: entry.scope, key, type: "wrong_family" });
      continue;
    }
    if (scope.mode === "all") {
      granted.set(key, {
        ...base,
        scope: { family: scope.family, mode: "all" },
      });
      continue;
    }

    const ids = [...new Set(scope.ids)];
    if (ids.length === 0) {
      issues.push({ key, type: "empty_selection" });
      continue;
    }
    const malformed = ids.filter(id => !isModerationResourceId(id));
    if (malformed.length > 0) {
      issues.push({ ids: malformed, key, type: "invalid_resource" });
      continue;
    }
    granted.set(key, {
      ...base,
      scope: { family: scope.family, ids: ids.sort(), mode: "selected" },
    });
  }

  const selectedByFamily = new Map<string, Set<string>>();
  for (const grant of granted.values()) {
    if (grant.scope?.mode !== "selected") continue;
    const ids = selectedByFamily.get(grant.scope.family) ?? new Set<string>();
    for (const id of grant.scope.ids) ids.add(id);
    selectedByFamily.set(grant.scope.family, ids);
  }
  const foundByFamily = await Promise.all(
    [...selectedByFamily].map(async ([family, ids]) => {
      const scope = findModerationScope(registry, family);
      const resources = await scope?.definition.find(c, [...ids]);

      return [family, new Set(resources?.map(item => item.id))] as const;
    }),
  );
  for (const [family, found] of foundByFamily) {
    for (const [key, grant] of granted) {
      if (grant.scope?.mode !== "selected" || grant.scope.family !== family) {
        continue;
      }
      const missing = grant.scope.ids.filter(id => !found.has(id));
      if (missing.length > 0) {
        issues.push({ ids: missing, key, type: "unknown_resource" });
      }
    }
  }

  const dependencies = new Map<string, string[]>();
  for (const [key, grant] of granted) {
    dependencies.set(
      key,
      (index.get(key)?.dependsOn ?? []).map(permission =>
        staffPermissionKey({ ...grant, permission }),
      ),
    );
  }

  let changed = true;
  while (changed) {
    changed = false;
    for (const key of granted.keys()) {
      if (dependencies.get(key)?.some(dependency => !granted.has(dependency))) {
        granted.delete(key);
        changed = true;
      }
    }
  }

  for (const [key, grant] of granted) {
    for (const dependency of dependencies.get(key) ?? []) {
      const held = granted.get(dependency);
      if (held && !staffScopeCovers(held.scope, grant.scope)) {
        issues.push({ dependency, key, type: "dependency_scope" });
      }
    }
  }

  if (issues.length > 0) throw new StaffGrantValidationError(issues);

  return [...granted.values()];
};

export const staffGrantsWithinCeiling = (
  requested: readonly PermissionsStaffArgs[],
  ceiling: readonly PermissionsStaffArgs[],
): boolean =>
  requested.every(grant =>
    ceiling.some(
      held =>
        staffPermissionKey(held) === staffPermissionKey(grant) &&
        staffScopeCovers(held.scope, grant.scope),
    ),
  );
