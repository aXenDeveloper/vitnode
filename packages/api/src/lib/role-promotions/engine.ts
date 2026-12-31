import type { SQL } from "drizzle-orm";
import type { Context } from "hono";

import { and, asc, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { z } from "zod";

import type {
  PromotionCondition,
  PromotionConditions,
} from "@/lib/shared/role-automation";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import { core_admin_permissions } from "@/database/admins";
import { core_files } from "@/database/files";
import { core_moderators_permissions } from "@/database/moderators";
import {
  core_role_promotion_applications,
  core_role_promotion_rules,
} from "@/database/role-automation";
import { core_roles } from "@/database/roles";
import {
  core_users,
  core_users_role_grants,
  core_users_secondary_roles,
} from "@/database/users";
import { rolePromotionAppliedEvent } from "@/events/roles";
import { describeError } from "@/lib/error-details";
import { roleGrantedNotification } from "@/lib/notifications/core-types";
import {
  flattenConditions,
  isPromotionConditionGroup,
  PROMOTION_MATCH,
  PROMOTION_MAX_CONDITIONS,
  PROMOTION_OPERATORS,
  PROMOTION_RULE_ACTIONS,
  PROMOTION_RULE_MODES,
  ROLE_GRANT_MAX_DAYS,
} from "@/lib/shared/role-automation";
import { storageUrlOf } from "@/lib/storage-url";
import {
  invalidateMemberRoles,
  isStaffRoleCondition,
  readDefaultRoleId,
  readRunningPrimaryGrant,
  RoleGrantError,
  RoleGrantsModel,
  roleNotificationName,
} from "@/models/role-grants";
import { isStaffRole } from "@/modules/admin/roles/lib/assert-manage-admin-role";

import type { CriterionContext } from "./criteria";

import {
  holdsAnyRole,
  isSuspended,
  promotionContentTypes,
  promotionCriterion,
} from "./criteria";

/** Members one rule handles per run; the rest follow on the next run. */
export const PROMOTION_BATCH_SIZE = 500;
/** Members a preview lists. */
const PREVIEW_SAMPLE = 20;

const zodCondition = z.object({
  contentType: z.string().max(300).optional(),
  op: z.enum(PROMOTION_OPERATORS),
  type: z.string().min(1).max(64),
  value: z.union([
    z.boolean(),
    z.number().int().min(0).max(1_000_000_000),
    z.array(z.number().int().positive()).max(100),
  ]),
});

/** The shape of a rule's `conditions`; {@link checkPromotionRule} checks the meaning. */
export const zodPromotionConditions = z.object({
  items: z
    .array(
      z.union([
        zodCondition,
        z.object({
          items: z.array(zodCondition).min(1),
          match: z.enum(PROMOTION_MATCH),
        }),
      ]),
    )
    .min(1),
  match: z.enum(PROMOTION_MATCH),
});

/** What the rule editor sends - also what preview and the member check take. */
export const zodPromotionRuleInput = z.object({
  action: z.enum(PROMOTION_RULE_ACTIONS),
  conditions: zodPromotionConditions,
  durationDays: z.number().int().min(1).max(ROLE_GRANT_MAX_DAYS).nullable(),
  enabled: z.boolean(),
  excludeRoleIds: z.array(z.number().int().positive()).max(100),
  fromRoleIds: z.array(z.number().int().positive()).max(100),
  mode: z.enum(PROMOTION_RULE_MODES),
  name: z.string().trim().min(1).max(255),
  roleId: z.number().int().positive(),
  stopProcessing: z.boolean(),
});

export type PromotionRuleInput = z.infer<typeof zodPromotionRuleInput>;

/** A rule still being written, whose role may not be picked yet. */
export interface PromotionRuleDraft extends Omit<PromotionRuleInput, "roleId"> {
  roleId: null | number;
}

/** A rule as the engine runs it: the input plus its id. */
export interface PromotionRule extends PromotionRuleInput {
  id: number;
}

/**
 * Checks what the schema cannot: known condition types, allowed operators,
 * values of the right kind, existing roles and content types, and a target
 * role without staff powers. Returns an error code, or `null` when valid.
 */
export const checkPromotionRule = async (
  c: Context,
  rule: PromotionRuleDraft,
): Promise<null | string> => {
  const db = (c as Context<EnvVitNode>).get("db");
  const conditions = flattenConditions(rule.conditions);
  if (conditions.length > PROMOTION_MAX_CONDITIONS)
    return "too_many_conditions";
  if (rule.action === "remove_secondary" && rule.durationDays !== null) {
    return "invalid_duration";
  }

  const contentTypes = promotionContentTypes(c);
  const roleIds = new Set<number>([
    ...(rule.roleId === null ? [] : [rule.roleId]),
    ...rule.fromRoleIds,
    ...rule.excludeRoleIds,
  ]);
  for (const condition of conditions) {
    const criterion = promotionCriterion(condition.type);
    if (!criterion) return "invalid_condition";
    if (!criterion.operators.includes(condition.op)) return "invalid_condition";
    const valid =
      criterion.input === "boolean"
        ? typeof condition.value === "boolean"
        : criterion.input === "roles"
          ? Array.isArray(condition.value) && condition.value.length > 0
          : typeof condition.value === "number";
    if (!valid) return "invalid_condition";
    if (
      criterion.input === "content_count" &&
      !contentTypes.some(type => type.key === condition.contentType)
    ) {
      return "invalid_condition";
    }
    if (Array.isArray(condition.value)) {
      for (const id of condition.value) roleIds.add(id);
    }
  }

  if (roleIds.size === 0) return null;
  const roles = await db
    .select({ guest: core_roles.guest, id: core_roles.id })
    .from(core_roles)
    .where(inArray(core_roles.id, [...roleIds]));
  if (roles.length !== roleIds.size) return "invalid_role";
  if (rule.roleId === null) return null;
  if (roles.find(role => role.id === rule.roleId)?.guest) return "invalid_role";
  if (await isStaffRole(c, rule.roleId)) return "staff_role";

  return null;
};

const conditionSql = (
  ctx: CriterionContext,
  condition: PromotionCondition,
): SQL =>
  promotionCriterion(condition.type)?.where(ctx, condition) ?? sql`false`;

const joinMatch = (parts: SQL[], match: "all" | "any"): SQL =>
  parts.length === 0
    ? sql`true`
    : sql`(${sql.join(parts, match === "all" ? sql` and ` : sql` or `)})`;

/** The whole condition tree as one SQL predicate on `core_users`. */
export const conditionsSql = (
  ctx: CriterionContext,
  conditions: PromotionConditions,
): SQL =>
  joinMatch(
    conditions.items.map(item =>
      isPromotionConditionGroup(item)
        ? joinMatch(
            item.items.map(condition => conditionSql(ctx, condition)),
            item.match,
          )
        : conditionSql(ctx, item),
    ),
    conditions.match,
  );

const runningPrimaryGrant = sql`(select ${core_users_role_grants.previousRoleId} from ${core_users_role_grants} where ${core_users_role_grants.userId} = ${core_users.id} and ${core_users_role_grants.slot} = 'primary' and ${core_users_role_grants.endedAt} is null limit 1)`;

/** The role a member returns to: the base of a running temporary primary role, else the primary role. */
const baseRoleSql = sql`coalesce(${runningPrimaryGrant}, ${core_users.roleId})`;

/** Staff: a staff role (primary, secondary or waiting under a temporary one) or a personal staff entry. */
const isStaffUser = sql`(
  ${isStaffRoleCondition(core_users.roleId)}
  or ${isStaffRoleCondition(baseRoleSql)}
  or exists (select 1 from ${core_users_secondary_roles} where ${core_users_secondary_roles.userId} = ${core_users.id} and ${isStaffRoleCondition(core_users_secondary_roles.roleId)})
  or exists (select 1 from ${core_admin_permissions} where ${core_admin_permissions.userId} = ${core_users.id})
  or exists (select 1 from ${core_moderators_permissions} where ${core_moderators_permissions.userId} = ${core_users.id})
)`;

/** Members a rule may ever touch: never staff, never suspended members. */
const eligibleSql = sql`not ${isStaffUser} and not ${isSuspended}`;

const scopeSql = (ctx: CriterionContext, rule: PromotionRuleDraft): SQL =>
  and(
    rule.fromRoleIds.length ? holdsAnyRole(ctx, rule.fromRoleIds) : undefined,
    rule.excludeRoleIds.length
      ? sql`not ${holdsAnyRole(ctx, rule.excludeRoleIds)}`
      : undefined,
  ) ?? sql`true`;

const hasRunningPrimaryGrant = sql`exists (select 1 from ${core_users_role_grants} where ${core_users_role_grants.userId} = ${core_users.id} and ${core_users_role_grants.slot} = 'primary' and ${core_users_role_grants.endedAt} is null)`;

const holdsSecondary = (roleId: number, permanentOnly = false): SQL =>
  sql`exists (select 1 from ${core_users_secondary_roles} where ${core_users_secondary_roles.userId} = ${core_users.id} and ${core_users_secondary_roles.roleId} = ${roleId}${
    permanentOnly
      ? sql` and ${core_users_secondary_roles.grantId} is null`
      : sql``
  })`;

/** The member does not have the result of the rule's action yet. */
const actionNeededSql = (rule: PromotionRuleInput): SQL => {
  switch (rule.action) {
    case "add_secondary":
      return sql`${core_users.roleId} <> ${rule.roleId} and not ${holdsSecondary(rule.roleId)}`;
    case "remove_secondary":
      return holdsSecondary(rule.roleId, true);
    case "set_primary":
      return rule.durationDays === null
        ? sql`${baseRoleSql} <> ${rule.roleId}`
        : sql`${core_users.roleId} <> ${rule.roleId} and not ${hasRunningPrimaryGrant}`;
  }
};

const applied = (ruleId: number): SQL =>
  sql`exists (select 1 from ${core_role_promotion_applications} where ${core_role_promotion_applications.ruleId} = ${ruleId} and ${core_role_promotion_applications.userId} = ${core_users.id})`;

/** Applied, and for a rule with a duration: its grant still runs. */
const stillApplied = (rule: PromotionRule): SQL =>
  rule.durationDays === null
    ? applied(rule.id)
    : sql`exists (select 1 from ${core_role_promotion_applications} join ${core_users_role_grants} on ${core_users_role_grants.id} = ${core_role_promotion_applications.grantId} where ${core_role_promotion_applications.ruleId} = ${rule.id} and ${core_role_promotion_applications.userId} = ${core_users.id} and ${core_users_role_grants.endedAt} is null)`;

/**
 * Undoing the rule would hand the member a role that carries staff powers by
 * now: the role a permanent promotion replaced, or the one that waits under a
 * temporary promotion that still runs.
 */
const returnsToStaffRole = (rule: PromotionRule): SQL =>
  rule.action === "set_primary"
    ? sql`exists (select 1 from ${core_role_promotion_applications} left join ${core_users_role_grants} on ${core_users_role_grants.id} = ${core_role_promotion_applications.grantId} and ${core_users_role_grants.endedAt} is null where ${core_role_promotion_applications.ruleId} = ${rule.id} and ${core_role_promotion_applications.userId} = ${core_users.id} and ((${core_role_promotion_applications.grantId} is null and ${isStaffRoleCondition(core_role_promotion_applications.previousRoleId)}) or ${isStaffRoleCondition(core_users_role_grants.previousRoleId)}))`
    : sql`false`;

const matchSql = (ctx: CriterionContext, rule: PromotionRuleDraft): SQL =>
  sql`${eligibleSql} and ${scopeSql(ctx, rule)} and ${conditionsSql(ctx, rule.conditions)}`;

const criterionContext = (c: Context): CriterionContext => ({
  contentTypes: promotionContentTypes(c),
});

const applicationOf = (rule: PromotionRule, userId: number) =>
  and(
    eq(core_role_promotion_applications.ruleId, rule.id),
    eq(core_role_promotion_applications.userId, userId),
  );

const permanentSecondaryOf = (rule: PromotionRule, userId: number) =>
  and(
    eq(core_users_secondary_roles.userId, userId),
    eq(core_users_secondary_roles.roleId, rule.roleId),
    isNull(core_users_secondary_roles.grantId),
  );

/** Applies a rule's action to one member and records it. `false` when nothing changed. */
const applyToUser = async (
  c: Context<EnvVitNode>,
  rule: PromotionRule,
  userId: number,
): Promise<boolean> => {
  const db = c.get("db");
  const grants = new RoleGrantsModel(c);

  if (rule.durationDays !== null && rule.action !== "remove_secondary") {
    try {
      const result = await grants.grant({
        days: rule.durationDays,
        roleId: rule.roleId,
        slot: rule.action === "set_primary" ? "primary" : "secondary",
        source: "promotion",
        sourceRef: String(rule.id),
        userId,
      });
      await db
        .insert(core_role_promotion_applications)
        .values({ grantId: result.grantId, ruleId: rule.id, userId })
        .onConflictDoUpdate({
          set: { appliedAt: new Date(), grantId: result.grantId },
          target: [
            core_role_promotion_applications.ruleId,
            core_role_promotion_applications.userId,
          ],
        });

      return true;
    } catch (error) {
      if (error instanceof RoleGrantError) return false;
      throw error;
    }
  }

  const changed = await db.transaction(async tx => {
    const [user] = await tx
      .select({ roleId: core_users.roleId })
      .from(core_users)
      .where(eq(core_users.id, userId))
      .for("update")
      .limit(1);
    if (!user) return false;

    let previousRoleId: null | number = null;
    if (rule.action === "set_primary") {
      const running = await readRunningPrimaryGrant(tx, userId);
      previousRoleId = running ? running.previousRoleId : user.roleId;
      if (previousRoleId === rule.roleId) return false;
      await grants.setBaseRole(tx, { roleId: rule.roleId, userId });
    } else if (rule.action === "add_secondary") {
      if (user.roleId === rule.roleId) return false;
      const inserted = await tx
        .insert(core_users_secondary_roles)
        .values({ roleId: rule.roleId, userId })
        .onConflictDoNothing()
        .returning({ roleId: core_users_secondary_roles.roleId });
      if (inserted.length === 0) return false;
    } else {
      const removed = await tx
        .delete(core_users_secondary_roles)
        .where(permanentSecondaryOf(rule, userId))
        .returning({ roleId: core_users_secondary_roles.roleId });
      if (removed.length === 0) return false;
    }

    await tx
      .insert(core_role_promotion_applications)
      .values({ previousRoleId, ruleId: rule.id, userId })
      .onConflictDoUpdate({
        set: { appliedAt: new Date(), grantId: null, previousRoleId },
        target: [
          core_role_promotion_applications.ruleId,
          core_role_promotion_applications.userId,
        ],
      });

    if (rule.action !== "remove_secondary") {
      await c.get("notifications").publish({
        actorId: null,
        data: {
          expiresAt: null,
          grantId: 0,
          roleName: await roleNotificationName(c, rule.roleId),
        },
        idempotencyKey: `role-promoted:${rule.id}:${userId}:${Date.now()}`,
        recipients: [userId],
        tx,
        type: roleGrantedNotification,
      });
    }

    return true;
  });
  if (changed) await invalidateMemberRoles(c, userId);

  return changed;
};

/** Undoes what a `sync` rule did for a member who no longer matches. */
const revertForUser = async (
  c: Context<EnvVitNode>,
  rule: PromotionRule,
  userId: number,
): Promise<void> => {
  const db = c.get("db");
  const [application] = await db
    .select({
      grantId: core_role_promotion_applications.grantId,
      previousRoleId: core_role_promotion_applications.previousRoleId,
    })
    .from(core_role_promotion_applications)
    .where(applicationOf(rule, userId))
    .limit(1);
  if (!application) return;

  if (application.grantId !== null) {
    await new RoleGrantsModel(c).end(application.grantId, {
      reason: "revoked",
    });
  } else {
    await db.transaction(async tx => {
      if (rule.action === "set_primary") {
        const [user] = await tx
          .select({ roleId: core_users.roleId })
          .from(core_users)
          .where(eq(core_users.id, userId))
          .for("update")
          .limit(1);
        const running = await readRunningPrimaryGrant(tx, userId);
        const base = running ? running.previousRoleId : user?.roleId;
        // Only when the role is still the one this rule set - staff win.
        if (base === rule.roleId) {
          await new RoleGrantsModel(c).setBaseRole(tx, {
            roleId: application.previousRoleId ?? (await readDefaultRoleId(tx)),
            userId,
          });
        }
      } else if (rule.action === "add_secondary") {
        await tx
          .delete(core_users_secondary_roles)
          .where(permanentSecondaryOf(rule, userId));
      } else {
        await tx
          .insert(core_users_secondary_roles)
          .values({ roleId: rule.roleId, userId })
          .onConflictDoNothing();
      }
    });
    await invalidateMemberRoles(c, userId);
  }

  await db
    .delete(core_role_promotion_applications)
    .where(applicationOf(rule, userId));
  await c.get("events").emit(rolePromotionAppliedEvent, {
    action: rule.action,
    reverted: true,
    roleId: rule.roleId,
    ruleId: rule.id,
    userId,
  });
};

export interface PromotionRunResult {
  applied: number;
  /** Members this rule applied to, for `stopProcessing`. */
  appliedUserIds: number[];
  reverted: number;
}

/**
 * Runs one rule for up to {@link PROMOTION_BATCH_SIZE} members: applies it to
 * those who match and lack its result, and - for `sync` rules - undoes it for
 * those who stopped matching. Members in `skipUserIds` are left alone.
 *
 * Never hands out staff powers: the rule does nothing while its role carries
 * them, and a member whose previous role does by now keeps the rule's role.
 */
export const runPromotionRule = async (
  c: Context,
  rule: PromotionRule,
  { skipUserIds = [] }: { skipUserIds?: number[] } = {},
): Promise<PromotionRunResult> => {
  if (await isStaffRole(c, rule.roleId)) {
    return { applied: 0, appliedUserIds: [], reverted: 0 };
  }

  const ctx = c as Context<EnvVitNode>;
  const db = ctx.get("db");
  const criteria = criterionContext(c);
  const skip = skipUserIds.length
    ? notInArray(core_users.id, skipUserIds)
    : undefined;

  const applies = and(
    matchSql(criteria, rule),
    actionNeededSql(rule),
    sql`not ${stillApplied(rule)}`,
  );
  const candidates = await db
    .select({ id: core_users.id })
    .from(core_users)
    .where(and(applies, skip))
    .orderBy(asc(core_users.id))
    .limit(PROMOTION_BATCH_SIZE);

  const appliedUserIds: number[] = [];
  for (const { id } of candidates) {
    // A long batch: staff may have given this member another role meanwhile.
    const [current] = await db
      .select({ id: core_users.id })
      .from(core_users)
      .where(and(applies, eq(core_users.id, id)))
      .limit(1);
    if (current && (await applyToUser(ctx, rule, id))) {
      appliedUserIds.push(id);
      await ctx.get("events").emit(rolePromotionAppliedEvent, {
        action: rule.action,
        reverted: false,
        roleId: rule.roleId,
        ruleId: rule.id,
        userId: id,
      });
    }
  }

  let reverted = 0;
  if (rule.mode === "sync") {
    const stale = await db
      .select({ id: core_users.id })
      .from(core_users)
      .where(
        and(
          applied(rule.id),
          sql`not (${matchSql({ ...criteria, appliedRule: rule }, rule)})`,
          sql`not ${returnsToStaffRole(rule)}`,
          skip,
        ),
      )
      .orderBy(asc(core_users.id))
      .limit(PROMOTION_BATCH_SIZE);
    for (const { id } of stale) {
      await revertForUser(ctx, rule, id);
      reverted += 1;
    }
  }

  await db
    .update(core_role_promotion_rules)
    .set({ lastRunAt: new Date() })
    .where(eq(core_role_promotion_rules.id, rule.id));

  return { applied: appliedUserIds.length, appliedUserIds, reverted };
};

/** Runs every enabled rule in order, honouring `stopProcessing`. */
export const runPromotionRules = async (c: Context): Promise<void> => {
  const ctx = c as Context<EnvVitNode>;
  const rules = await ctx
    .get("db")
    .select()
    .from(core_role_promotion_rules)
    .where(eq(core_role_promotion_rules.enabled, true))
    .orderBy(
      asc(core_role_promotion_rules.position),
      asc(core_role_promotion_rules.id),
    );

  const stopped: number[] = [];
  for (const row of rules) {
    try {
      const result = await runPromotionRule(c, toPromotionRule(row), {
        skipUserIds: stopped,
      });
      if (row.stopProcessing) stopped.push(...result.appliedUserIds);
    } catch (error) {
      await ctx
        .get("log")
        .error(
          `[role-promotions] Rule ${row.id} failed: ${describeError(error)}`,
        );
    }
  }
};

/** A stored rule row as the engine's {@link PromotionRule}. */
export const toPromotionRule = (
  row: typeof core_role_promotion_rules.$inferSelect,
): PromotionRule => ({
  action: row.action,
  conditions: row.conditions,
  durationDays: row.durationDays,
  enabled: row.enabled,
  excludeRoleIds: row.excludeRoleIds,
  fromRoleIds: row.fromRoleIds,
  id: row.id,
  mode: row.mode,
  name: row.name,
  roleId: row.roleId,
  stopProcessing: row.stopProcessing,
});

/**
 * How many members a (draft) rule matches right now, how many it would change,
 * and a sample of those who match. Without a role yet, nobody would change.
 */
export const previewPromotionRule = async (
  c: Context,
  rule: PromotionRuleDraft & { id?: number },
) => {
  const db = (c as Context<EnvVitNode>).get("db");
  const ctx = criterionContext(c);
  const match = matchSql(ctx, rule);
  const { id, roleId } = rule;
  const change =
    roleId === null
      ? sql`false`
      : and(
          match,
          actionNeededSql({ ...rule, roleId }),
          id === undefined
            ? undefined
            : sql`not ${stillApplied({ ...rule, id, roleId })}`,
        );
  const [[matching], [changing], sample] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(core_users)
      .where(match),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(core_users)
      .where(change),
    db
      .select({
        avatarColor: core_users.avatarColor,
        avatarKey: core_files.key,
        id: core_users.id,
        name: core_users.name,
        nameCode: core_users.nameCode,
      })
      .from(core_users)
      .leftJoin(core_files, eq(core_files.id, core_users.avatarId))
      .where(match)
      .orderBy(asc(core_users.id))
      .limit(PREVIEW_SAMPLE),
  ]);

  return {
    changing: changing?.total ?? 0,
    matching: matching?.total ?? 0,
    sample: sample.map(({ avatarKey, ...member }) => ({
      ...member,
      avatarUrl: storageUrlOf(c, avatarKey),
    })),
  };
};

/** Why a (draft) rule does or does not apply to one member, condition by condition. */
export const explainPromotionRule = async (
  c: Context,
  rule: PromotionRuleInput & { id?: number },
  userId: number,
) => {
  const db = (c as Context<EnvVitNode>).get("db");
  const ctx = criterionContext(c);
  const conditions = rule.conditions.items.flatMap((item, groupIndex) =>
    isPromotionConditionGroup(item)
      ? item.items.map((condition, index) => ({
          condition,
          path: [groupIndex, index],
        }))
      : [{ condition: item, path: [groupIndex] }],
  );

  const selection: Record<string, SQL> = {
    actionNeeded: actionNeededSql(rule),
    matches: conditionsSql(ctx, rule.conditions),
    scope: scopeSql(ctx, rule),
    staff: isStaffUser,
    suspended: isSuspended,
    alreadyApplied:
      rule.id === undefined
        ? sql`false`
        : stillApplied({ ...rule, id: rule.id }),
  };
  conditions.forEach(({ condition }, index) => {
    selection[`passed_${index}`] = conditionSql(ctx, condition);
    const value = promotionCriterion(condition.type)?.value?.(ctx, condition);
    if (value) selection[`value_${index}`] = value;
  });

  const [row] = (await db
    .select(
      Object.fromEntries(
        Object.entries(selection).map(([key, value]) => [key, value.as(key)]),
      ),
    )
    .from(core_users)
    .where(eq(core_users.id, userId))
    .limit(1)) as Record<string, unknown>[];
  if (!row) return null;

  const flag = (key: string) => row[key] === true;
  const valueOf = (raw: unknown): boolean | null | number =>
    typeof raw === "boolean" || typeof raw === "number" ? raw : null;

  return {
    alreadyApplied: flag("alreadyApplied"),
    actionNeeded: flag("actionNeeded"),
    conditions: conditions.map(({ path }, index) => ({
      passed: flag(`passed_${index}`),
      path,
      value: valueOf(row[`value_${index}`]),
    })),
    inScope: flag("scope"),
    matches: flag("matches"),
    staff: flag("staff"),
    suspended: flag("suspended"),
    wouldApply:
      !flag("staff") &&
      !flag("suspended") &&
      flag("scope") &&
      flag("matches") &&
      flag("actionNeeded") &&
      !flag("alreadyApplied"),
  };
};
