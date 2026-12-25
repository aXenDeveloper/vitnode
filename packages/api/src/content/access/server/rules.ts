import type { SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";

import { and, asc, eq, inArray, sql } from "drizzle-orm";

import type { ContentId } from "../../ids";
import type { ContentDatabase } from "../../server/service";
import type { ContentAccessAudience, ContentAccessOverrides } from "../policy";

import {
  core_content_access_rule_roles,
  core_content_access_rules,
} from "../../../database/content-access";
import { core_roles } from "../../../database/roles";
import { CONTENT_ACCESS_ACTIONS } from "../const";
import { ContentAccessRulesError } from "../errors";
import { readContentAccessOverrides } from "../policy";

/**
 * How a `roles` audience that includes guests is stored in the `mode` column.
 * Private to this file: everything else sees `mode: "roles"` with
 * `includeGuests`. A version that does not know it denies the rule.
 */
const STORED_ROLES_WITH_GUESTS = "roles_guests";

const storedModeOf = (audience: ContentAccessAudience): string =>
  audience.mode === "roles" && audience.includeGuests
    ? STORED_ROLES_WITH_GUESTS
    : audience.mode;

export type ContentAccessRuleMap = Map<string, ContentAccessOverrides>;

interface StoredRule {
  action: string;
  id: number;
  mode: string;
  roleId: null | number;
  scopeId: string;
}

const ruleMapOf = (rows: readonly StoredRule[]): ContentAccessRuleMap => {
  const raw = new Map<string, Record<string, unknown>>();
  for (const group of Map.groupBy(rows, row => row.id).values()) {
    const { scopeId, action, mode } = group[0];
    const entry = raw.get(scopeId) ?? {};
    const includeGuests = mode === STORED_ROLES_WITH_GUESTS;
    entry[action] =
      mode === "roles" || includeGuests
        ? {
            includeGuests,
            mode: "roles",
            roleIds: group.flatMap(({ roleId }) =>
              roleId === null ? [] : [roleId],
            ),
          }
        : { mode };
    raw.set(scopeId, entry);
  }

  // Through the defensive reader: an unknown mode becomes deny-all rather
  // than nothing, and an unknown action is ignored.
  return new Map(
    [...raw].map(([scopeId, value]) => [
      scopeId,
      readContentAccessOverrides(value),
    ]),
  );
};

/** The stored rules of some scopes of a family, keyed by scope id. */
export const readContentAccessRules = async (
  db: ContentDatabase,
  family: string,
  scopeIds: readonly string[],
): Promise<ContentAccessRuleMap> => {
  if (scopeIds.length === 0) return new Map();

  const rules = core_content_access_rules;
  const roles = core_content_access_rule_roles;
  // A roles rule stays even when its last role was deleted: an empty audience
  // denies access, whereas an absent rule would inherit.
  const rows = await db
    .select({
      action: rules.action,
      id: rules.id,
      mode: rules.mode,
      roleId: roles.roleId,
      scopeId: rules.scopeId,
    })
    .from(rules)
    .leftJoin(roles, eq(roles.ruleId, rules.id))
    .where(
      and(eq(rules.family, family), inArray(rules.scopeId, [...scopeIds])),
    );

  return ruleMapOf(rows);
};

/**
 * Every scope of a family with its parent, and every stored rule of theirs.
 * One statement on purpose: a scope committed together with its rules must
 * never be seen without them, which two reads could do. Read live, so a rule
 * saved a moment ago applies on the next request. Server-only.
 */
export const readContentAccessScopes = async (
  db: ContentDatabase,
  family: string,
  scopes: {
    id: PgColumn;
    /** Left out for a flat family. */
    parentId?: PgColumn;
    table: PgTable;
    where?: SQL;
  },
): Promise<{
  parents: Map<string, null | string>;
  rules: ContentAccessRuleMap;
}> => {
  const rules = core_content_access_rules;
  const roles = core_content_access_rule_roles;
  const rows = (await db
    .select({
      action: rules.action,
      mode: rules.mode,
      roleId: roles.roleId,
      ruleId: rules.id,
      scope: scopes.id,
      ...(scopes.parentId ? { parent: scopes.parentId } : {}),
    })
    .from(scopes.table)
    .leftJoin(
      rules,
      and(eq(rules.family, family), eq(rules.scopeId, sql`${scopes.id}::text`)),
    )
    .leftJoin(roles, eq(roles.ruleId, rules.id))
    .where(scopes.where)) as {
    action: null | string;
    mode: null | string;
    parent?: ContentId | null;
    roleId: null | number;
    ruleId: null | number;
    scope: ContentId;
  }[];

  return {
    parents: new Map(
      rows.map(({ parent, scope }) => [
        String(scope),
        parent === null || parent === undefined ? null : String(parent),
      ]),
    ),
    rules: ruleMapOf(
      rows.flatMap(({ action, mode, roleId, ruleId, scope }) =>
        action === null || mode === null || ruleId === null
          ? []
          : [{ action, id: ruleId, mode, roleId, scopeId: String(scope) }],
      ),
    ),
  };
};

/**
 * The role ids among `ids` that cannot be used in an audience: missing ones and
 * the guest role (roles are held by signed-in members; guests are let in with
 * `includeGuests`). Locks the others, so none is deleted before the commit.
 */
const unusableContentAccessRoleIds = async (
  db: ContentDatabase,
  ids: readonly number[],
): Promise<number[]> => {
  if (ids.length === 0) return [];
  const rows = await db
    .select({ guest: core_roles.guest, id: core_roles.id })
    .from(core_roles)
    .where(inArray(core_roles.id, [...ids]))
    .orderBy(asc(core_roles.id))
    .for("key share");
  const usable = new Set(rows.filter(row => !row.guest).map(row => row.id));

  return ids.filter(id => !usable.has(id));
};

/**
 * Replaces one scope's rules with `overrides` in one transaction, a savepoint
 * when `db` is one already. An action left out inherits. Validated by the
 * caller with `zodContentAccessOverrides`.
 * `within` runs last inside the same transaction - the audit entry, which
 * then commits or rolls back with the rules.
 *
 * @throws {ContentAccessRulesError} `unknownRole`, when an audience names a
 * role that does not exist or is the guest role.
 */
export const replaceContentAccessRules = async (
  db: ContentDatabase,
  {
    family,
    overrides,
    scopeId,
    within,
  }: {
    family: string;
    overrides: ContentAccessOverrides;
    scopeId: string;
    within?: (tx: ContentDatabase) => Promise<void>;
  },
): Promise<void> => {
  const roleIds = [
    ...new Set(
      Object.values(overrides).flatMap(audience =>
        audience?.mode === "roles" ? audience.roleIds : [],
      ),
    ),
  ];

  await db.transaction(async tx => {
    const unusable = await unusableContentAccessRoleIds(tx, roleIds);
    if (unusable.length > 0) {
      throw new ContentAccessRulesError(
        `Role ${unusable.join(", ")} does not exist or cannot be chosen.`,
        { code: "unknownRole", family, roleIds: unusable },
      );
    }

    await tx
      .delete(core_content_access_rules)
      .where(
        and(
          eq(core_content_access_rules.family, family),
          eq(core_content_access_rules.scopeId, scopeId),
        ),
      );

    const entries = CONTENT_ACCESS_ACTIONS.flatMap(action => {
      const audience = overrides[action];

      return audience ? [[action, audience] as const] : [];
    });
    if (entries.length > 0) {
      const inserted = await tx
        .insert(core_content_access_rules)
        .values(
          entries.map(([action, audience]) => ({
            action,
            family,
            mode: storedModeOf(audience),
            scopeId,
          })),
        )
        .returning({
          action: core_content_access_rules.action,
          id: core_content_access_rules.id,
        });

      const audienceOf = new Map<string, ContentAccessAudience>(entries);
      const links = inserted.flatMap(rule => {
        const audience = audienceOf.get(rule.action);

        return audience?.mode === "roles"
          ? audience.roleIds.map(roleId => ({ roleId, ruleId: rule.id }))
          : [];
      });
      if (links.length > 0) {
        await tx.insert(core_content_access_rule_roles).values(links);
      }
    }

    await within?.(tx);
  });
};

/** Removes every rule of the given scopes, when the scopes themselves go. */
export const deleteContentAccessRules = async (
  db: ContentDatabase,
  family: string,
  scopeIds: readonly string[],
): Promise<void> => {
  if (scopeIds.length === 0) return;
  await db
    .delete(core_content_access_rules)
    .where(
      and(
        eq(core_content_access_rules.family, family),
        inArray(core_content_access_rules.scopeId, [...scopeIds]),
      ),
    );
};
