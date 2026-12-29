import type { SQL, SQLWrapper } from "drizzle-orm";
import type { Context } from "hono";

import { sql } from "drizzle-orm";

import type {
  PromotionCondition,
  PromotionInputKind,
  PromotionOperator,
  PromotionRuleAction,
} from "@/lib/shared/role-automation";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import { contentTypeName } from "@/content/admin/labels";
import { isLocalizedContentField } from "@/content/localization";
import { isContentCollectionField } from "@/content/paths";
import { core_users_passkeys } from "@/database/passkeys";
import { core_reactions_entries } from "@/database/reactions";
import { core_role_promotion_applications } from "@/database/role-automation";
import { core_roles } from "@/database/roles";
import {
  core_users,
  core_users_role_grants,
  core_users_secondary_roles,
} from "@/database/users";
import {
  core_moderation_role_sanctions,
  core_moderation_sanctions,
  core_moderation_warnings,
} from "@/database/warnings";

/** Where a condition type sits in the rule editor's picker. */
export const PROMOTION_CRITERION_GROUPS = [
  "activity",
  "account",
  "presence",
  "moderation",
  "roles",
] as const;
export type PromotionCriterionGroup =
  (typeof PROMOTION_CRITERION_GROUPS)[number];

/**
 * A condition type admins pick in the rule editor. Its SQL is evaluated for
 * every member at once, against the outer `core_users` row.
 */
export interface PromotionCriterion {
  group: PromotionCriterionGroup;
  id: string;
  input: PromotionInputKind;
  operators: readonly PromotionOperator[];
  /** The member's current value, shown when staff check one member. */
  value?: (ctx: CriterionContext, condition: PromotionCondition) => SQL;
  where: (ctx: CriterionContext, condition: PromotionCondition) => SQL;
}

export interface CriterionContext {
  /**
   * Set when deciding whether to undo this rule. Role checks then ignore its
   * own change: a rule that moves Newcomers to Regular would otherwise stop
   * matching everyone it promotes, and promote them again on the next run.
   */
  appliedRule?: { action: PromotionRuleAction; id: number; roleId: number };
  contentTypes: PromotionContentType[];
}

/** A content type members own, countable by a `content_count` condition. */
export interface PromotionContentType {
  /** `{pluginId}:{contentTypeId}` - what a condition stores. */
  key: string;
  /** Fallback name, e.g. "Post", until the plugin's translation loads. */
  name: string;
  ownerColumn: string;
  pluginId: string;
  /** Count published, visible, not deleted rows only. */
  published: {
    deleted: boolean;
    hidden: boolean;
    publication: boolean;
    trashed?: boolean;
  };
  tableName: string;
  typeId: string;
}

// Rules are checked when saved. A value of the wrong kind stops the rule here:
// any default would silently widen who it matches.
const wrongValue = ({ type }: PromotionCondition): Error =>
  new Error(`The "${type}" condition has a value of the wrong kind.`);

const numberOf = (condition: PromotionCondition): number => {
  if (typeof condition.value !== "number") throw wrongValue(condition);

  return condition.value;
};

const roleIdsOf = (condition: PromotionCondition): number[] => {
  if (!Array.isArray(condition.value)) throw wrongValue(condition);

  return condition.value;
};

const compare = (value: SQL, condition: PromotionCondition): SQL =>
  condition.op === "lte"
    ? sql`${value} <= ${numberOf(condition)}`
    : sql`${value} >= ${numberOf(condition)}`;

const is = (predicate: SQL, condition: PromotionCondition): SQL => {
  if (typeof condition.value !== "boolean") throw wrongValue(condition);

  return condition.value ? predicate : sql`not (${predicate})`;
};

const daysAgo = (days: number): SQL =>
  sql`now() - make_interval(days => ${days})`;

const inRoles = (column: SQLWrapper, roleIds: number[]): SQL =>
  roleIds.length === 0
    ? sql`false`
    : sql`${column} in (${sql.join(
        roleIds.map(id => sql`${id}`),
        sql`, `,
      )})`;

const holdsPrimary = (roleIds: number[]): SQL =>
  inRoles(core_users.roleId, roleIds);

const holdsSecondary = (roleIds: number[]): SQL =>
  sql`exists (select 1 from ${core_users_secondary_roles} where ${core_users_secondary_roles.userId} = ${core_users.id} and ${inRoles(core_users_secondary_roles.roleId, roleIds)})`;

/** The primary role an applied rule replaced is one of the roles. */
const hadPrimary = (ruleId: number, roleIds: number[]): SQL =>
  sql`exists (select 1 from ${core_role_promotion_applications} left join ${core_users_role_grants} on ${core_users_role_grants.id} = ${core_role_promotion_applications.grantId} where ${core_role_promotion_applications.ruleId} = ${ruleId} and ${core_role_promotion_applications.userId} = ${core_users.id} and ${inRoles(
    sql`case when ${core_role_promotion_applications.grantId} is null then ${core_role_promotion_applications.previousRoleId} when ${core_users_role_grants.endedAt} is null then ${core_users_role_grants.previousRoleId} end`,
    roleIds,
  )})`;

/**
 * Members holding any of the roles, as primary or secondary. With
 * `ctx.appliedRule` it answers for their roles without that rule's change.
 */
export const holdsAnyRole = (
  { appliedRule }: CriterionContext,
  roleIds: number[],
): SQL => {
  if (!appliedRule) {
    return sql`(${holdsPrimary(roleIds)} or ${holdsSecondary(roleIds)})`;
  }
  const { action, id, roleId } = appliedRule;
  const others = roleIds.filter(item => item !== roleId);
  switch (action) {
    case "add_secondary":
      return sql`(${holdsPrimary(others)} or ${holdsSecondary(others)})`;
    case "remove_secondary":
      return roleIds.includes(roleId)
        ? sql`true`
        : sql`(${holdsPrimary(roleIds)} or ${holdsSecondary(roleIds)})`;
    case "set_primary":
      return sql`(${holdsPrimary(others)} or ${holdsSecondary(roleIds)} or ${hadPrimary(id, roleIds)})`;
  }
};

const activeWarningPoints = sql`(select coalesce(sum(${core_moderation_warnings.points}), 0)::int from ${core_moderation_warnings} where ${core_moderation_warnings.userId} = ${core_users.id} and ${core_moderation_warnings.revokedAt} is null and (${core_moderation_warnings.expiresAt} is null or ${core_moderation_warnings.expiresAt} > now()))`;

const reactionsGiven = sql`(select count(*)::int from ${core_reactions_entries} where ${core_reactions_entries.userId} = ${core_users.id})`;

const hasPasskey = sql`exists (select 1 from ${core_users_passkeys} where ${core_users_passkeys.userId} = ${core_users.id})`;

const suspensionInForce = (
  table:
    | typeof core_moderation_role_sanctions
    | typeof core_moderation_sanctions,
): SQL =>
  sql`${table.type} = 'suspension' and ${table.revokedAt} is null and ${table.startsAt} <= now() and (${table.endsAt} is null or ${table.endsAt} > now())`;

const holdsRole = (roleId: SQLWrapper): SQL =>
  sql`(${core_users.roleId} = ${roleId} or exists (select 1 from ${core_users_secondary_roles} where ${core_users_secondary_roles.userId} = ${core_users.id} and ${core_users_secondary_roles.roleId} = ${roleId}))`;

/**
 * The member is suspended right now: their account, or a role they hold - which
 * leaves root members alone. The lighter sanctions do not count. The same rule
 * as `loadActiveSanctions`, for every member at once.
 */
export const isSuspended = sql`(
  exists (select 1 from ${core_moderation_sanctions} where ${core_moderation_sanctions.userId} = ${core_users.id} and ${suspensionInForce(core_moderation_sanctions)})
  or (
    exists (select 1 from ${core_moderation_role_sanctions} where ${holdsRole(core_moderation_role_sanctions.roleId)} and ${suspensionInForce(core_moderation_role_sanctions)})
    and not exists (select 1 from ${core_roles} where ${core_roles.root} = true and ${holdsRole(core_roles.id)})
  )
)`;

const contentCount = (
  ctx: CriterionContext,
  condition: PromotionCondition,
): null | SQL => {
  const type = ctx.contentTypes.find(
    entry => entry.key === condition.contentType,
  );
  if (!type) return null;
  const table = sql.identifier(type.tableName);
  const column = (name: string) => sql`${table}.${sql.identifier(name)}`;

  return sql`(select count(*)::int from ${table} where ${column(type.ownerColumn)} = ${core_users.id}${
    type.published.publication
      ? sql` and ${column("status")} = 'published' and ${column("publishedAt")} is not null and ${column("publishedAt")} <= now()`
      : sql``
  }${type.published.hidden ? sql` and ${column("hiddenAt")} is null` : sql``}${
    type.published.deleted ? sql` and ${column("deletedAt")} is null` : sql``
  }${type.published.trashed ? sql` and ${column("trashedAt")} is null` : sql``})`;
};

/** Every condition type core offers, in picker order. */
export const PROMOTION_CRITERIA: readonly PromotionCriterion[] = [
  {
    id: "reputation",
    group: "activity",
    input: "number",
    operators: ["gte", "lte"],
    value: () => sql`${core_users.reputation}`,
    where: (_ctx, condition) =>
      compare(sql`${core_users.reputation}`, condition),
  },
  {
    id: "content_count",
    group: "activity",
    input: "content_count",
    operators: ["gte", "lte"],
    value: (ctx, condition) => contentCount(ctx, condition) ?? sql`null`,
    where: (ctx, condition) => {
      const count = contentCount(ctx, condition);

      return count ? compare(count, condition) : sql`false`;
    },
  },
  {
    id: "reactions_given",
    group: "activity",
    input: "number",
    operators: ["gte", "lte"],
    value: () => reactionsGiven,
    where: (_ctx, condition) => compare(reactionsGiven, condition),
  },
  {
    id: "account_age_days",
    group: "account",
    input: "days",
    operators: ["gte", "lte"],
    value: () => sql`extract(day from now() - ${core_users.createdAt})::int`,
    where: (_ctx, condition) =>
      condition.op === "lte"
        ? sql`${core_users.createdAt} >= ${daysAgo(numberOf(condition))}`
        : sql`${core_users.createdAt} <= ${daysAgo(numberOf(condition))}`,
  },
  {
    id: "email_verified",
    group: "account",
    input: "boolean",
    operators: ["is"],
    value: () => sql`${core_users.emailVerified}`,
    where: (_ctx, condition) =>
      is(sql`${core_users.emailVerified} = true`, condition),
  },
  {
    id: "has_avatar",
    group: "account",
    input: "boolean",
    operators: ["is"],
    value: () => sql`${core_users.avatarId} is not null`,
    where: (_ctx, condition) =>
      is(sql`${core_users.avatarId} is not null`, condition),
  },
  {
    id: "has_passkey",
    group: "account",
    input: "boolean",
    operators: ["is"],
    value: () => hasPasskey,
    where: (_ctx, condition) => is(hasPasskey, condition),
  },
  {
    id: "last_seen",
    group: "presence",
    input: "days",
    operators: ["within", "not_within"],
    value: () => sql`extract(day from now() - ${core_users.lastSeenAt})::int`,
    where: (_ctx, condition) =>
      condition.op === "not_within"
        ? sql`(${core_users.lastSeenAt} is null or ${core_users.lastSeenAt} < ${daysAgo(numberOf(condition))})`
        : sql`${core_users.lastSeenAt} >= ${daysAgo(numberOf(condition))}`,
  },
  {
    id: "warning_points",
    group: "moderation",
    input: "number",
    operators: ["lte", "gte"],
    value: () => activeWarningPoints,
    where: (_ctx, condition) => compare(activeWarningPoints, condition),
  },
  {
    id: "suspended",
    group: "moderation",
    input: "boolean",
    operators: ["is"],
    value: () => isSuspended,
    where: (_ctx, condition) => is(isSuspended, condition),
  },
  {
    id: "has_role",
    group: "roles",
    input: "roles",
    operators: ["is", "is_not"],
    where: (ctx, condition) => {
      const holds = holdsAnyRole(ctx, roleIdsOf(condition));

      return condition.op === "is_not" ? sql`not ${holds}` : holds;
    },
  },
];

export const promotionCriterion = (
  id: string,
): PromotionCriterion | undefined =>
  PROMOTION_CRITERIA.find(criterion => criterion.id === id);

/**
 * The installed content types a `content_count` condition can count: those
 * with a single owner stored on the main table (not a multi-author field).
 */
export const promotionContentTypes = (c: Context): PromotionContentType[] =>
  ((c as Context<EnvVitNode>).get("core")?.contentTypes ?? []).flatMap(
    ({ definition, pluginId }) => {
      const ownerField =
        definition.search.authorField ?? definition.publicWrite.ownerField;
      const field = ownerField ? definition.fields[ownerField] : undefined;
      // Only an owner stored on the main table: a localized field lives on the
      // translation table, and a multi-user field in a junction table.
      if (
        !ownerField ||
        !field ||
        isLocalizedContentField(field) ||
        isContentCollectionField(field) ||
        field.kind === "group"
      ) {
        return [];
      }

      return [
        {
          key: `${pluginId}:${definition.id}`,
          name: contentTypeName(definition.id),
          ownerColumn: ownerField,
          pluginId,
          published: {
            deleted: definition.thread.enabled,
            hidden: definition.visibility.enabled,
            publication: definition.publication.enabled,
            trashed: definition.trash.enabled,
          },
          tableName: definition.tableName,
          typeId: definition.id,
        },
      ];
    },
  );
