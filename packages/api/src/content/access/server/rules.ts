import type { Context } from "hono";

import { and, eq, inArray } from "drizzle-orm";

import type { ContentDatabase } from "../../server/service";
import type { ContentAccessAudience, ContentAccessOverrides } from "../policy";

import {
  core_content_access_rule_roles,
  core_content_access_rules,
} from "../../../database/content-access";
import { core_roles } from "../../../database/roles";
import { createRequestMemo } from "../../../lib/request-scope";
import { CONTENT_ACCESS_ACTIONS } from "../const";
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

const memos = createRequestMemo<ContentAccessRuleMap>();

const readRules = async (
  db: ContentDatabase,
  family: string,
  scopeIds?: readonly string[],
): Promise<ContentAccessRuleMap> => {
  if (scopeIds?.length === 0) return new Map();

  const rules = core_content_access_rules;
  const roles = core_content_access_rule_roles;
  // Preserve a roles rule even when its last role was deleted, along with its
  // guest grant. An empty audience denies access, whereas an absent rule would
  // inherit.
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
      and(
        eq(rules.family, family),
        scopeIds ? inArray(rules.scopeId, [...scopeIds]) : undefined,
      ),
    );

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

/**
 * Every stored rule of one scope family, keyed by scope id. Read live once per
 * request (or once per page render, see `requestScopeOf`), so a rule saved a
 * moment ago applies on the next request. Server-only.
 */
export const loadContentAccessRules = async (
  c: Context,
  family: string,
): Promise<ContentAccessRuleMap> =>
  await memos.get(c, family, async () => await readRules(c.get("db"), family));

export const forgetContentAccessRules = (c: Context): void => {
  memos.forget(c);
};

export class ContentAccessRoleError extends Error {
  constructor(roleIds: number[]) {
    super(`Unknown or unusable role ids: ${roleIds.join(", ")}.`);
    this.name = "ContentAccessRoleError";
    this.roleIds = roleIds;
  }

  readonly roleIds: number[];
}

/**
 * The role ids among `ids` that cannot be used in an audience: missing ones and
 * the guest role (roles are held by signed-in members; guests are let in with
 * `includeGuests`).
 */
export const unusableContentAccessRoleIds = async (
  db: ContentDatabase,
  ids: readonly number[],
): Promise<number[]> => {
  if (ids.length === 0) return [];
  const rows = await db
    .select({ guest: core_roles.guest, id: core_roles.id })
    .from(core_roles)
    .where(inArray(core_roles.id, [...ids]));
  const usable = new Set(rows.filter(row => !row.guest).map(row => row.id));

  return ids.filter(id => !usable.has(id));
};

/**
 * Replaces one scope's rules with `overrides` in one transaction. An action
 * left out inherits. Validated by the caller with `zodContentAccessOverrides`.
 * `within` runs last inside the same transaction - the audit entry, which
 * then commits or rolls back with the rules.
 *
 * @throws {ContentAccessRoleError} When an audience names a role that does not
 * exist or is the guest role.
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
    if (unusable.length > 0) throw new ContentAccessRoleError(unusable);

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

/** Whether any rule of the family exists at all, for diagnostics. */
export const readContentAccessRulesOf = readRules;
