/**
 * Temporary roles and promotion rules, for AdminCP → Users → Roles and each
 * member's Settings → Memberships: roles given by staff that are running,
 * about to end or over, two rules that already promoted members and two
 * switched off.
 *
 * Grants and rules go through the AdminCP APIs, so members' roles,
 * notifications and the audit log are real; `backdate` dates them. Without
 * database access (`--no-backdate`) everything looks done just now.
 *
 * Rules only ever look at members holding a demo role, so the hourly job never
 * promotes the install's own members.
 */
import type { Client } from "./lib/client";
import type { DemoContext, DemoSql } from "./types";

import { backdateNotification } from "./lib/backdate";
import { answerOf, api, CORE_PLUGIN } from "./lib/client";
import { defineDemoModule } from "./types";

const GRANTS = api(CORE_PLUGIN, "/admin/role-grants");
const RULES = api(CORE_PLUGIN, "/admin/role-promotions");
const DAY = 86_400_000;

type Slot = "primary" | "secondary";

/**
 * A role somebody holds, or held, for a while. Days are real days before now,
 * not fractions of `--days`: a 30-day role lasts 30 days. The fractions only
 * spread them over the day. What started before the timeline opened is skipped.
 */
interface PlannedGrant {
  days: number;
  /** Staff took it back this many days before now. Unset: it runs out on its own. */
  endedEarly?: number;
  handle: string;
  note?: string;
  role: string;
  slot: Slot;
  start: number;
}

const DEMO_GRANTS: readonly PlannedGrant[] = [
  // Ends within a week, so it shows as expiring soon.
  {
    handle: "priya",
    role: "barista",
    slot: "primary",
    days: 14,
    start: 9.13,
    note: "Guest barista for the espresso basics week.",
  },
  {
    handle: "leo",
    role: "cold-brew",
    slot: "secondary",
    days: 90,
    start: 20.31,
    note: "Won the summer cold brew challenge.",
  },
  {
    handle: "jonas",
    role: "reviewer",
    slot: "secondary",
    days: 180,
    start: 4.07,
    note: "Testing grinders for the buying guide.",
  },
  // Over: ran out, and taken back early.
  {
    handle: "ines",
    role: "latte",
    slot: "primary",
    days: 7,
    start: 21.22,
    note: "Latte art week host.",
  },
  {
    handle: "hana",
    role: "roaster",
    slot: "primary",
    days: 30,
    start: 25.4,
    endedEarly: 18.26,
    note: "Stepped back after a week, too busy.",
  },
];

interface Condition {
  contentType?: string;
  op: string;
  type: string;
  value: boolean | number | number[];
}

interface PlannedRule {
  action: "add_secondary" | "remove_secondary" | "set_primary";
  /** When its first members were promoted, in days before now. Off: never ran. */
  applied?: number;
  conditions: {
    items: (Condition | { items: Condition[]; match: "all" | "any" })[];
    match: "all" | "any";
  };
  durationDays: null | number;
  /** Keys of demo roles; never empty, see the top of this file. */
  from: [string, ...string[]];
  mode: "once" | "sync";
  name: string;
  role: string;
  stopProcessing?: boolean;
}

const FORUM_TOPIC = "@vitnode/forum:forum.topic";
const FORUM_COMMENT = "@vitnode/forum:forum.comment";
const BLOG_COMMENT = "@vitnode/blog:blog.comment";

const DEMO_RULES: readonly PlannedRule[] = [
  {
    name: "Newcomers become Regulars",
    action: "add_secondary",
    role: "regular",
    from: ["newcomer"],
    mode: "sync",
    durationDays: null,
    applied: 8.2,
    conditions: {
      match: "all",
      items: [
        { type: "reputation", op: "gte", value: 60 },
        { type: "warning_points", op: "lte", value: 0 },
        {
          match: "any",
          items: [
            {
              type: "content_count",
              contentType: FORUM_COMMENT,
              op: "gte",
              value: 5,
            },
            {
              type: "content_count",
              contentType: BLOG_COMMENT,
              op: "gte",
              value: 3,
            },
          ],
        },
      ],
    },
  },
  {
    name: "Top contributors, for a month",
    action: "add_secondary",
    role: "top-contributor",
    from: ["founding"],
    mode: "once",
    durationDays: 30,
    applied: 12.15,
    conditions: {
      match: "all",
      items: [
        { type: "reputation", op: "gte", value: 100 },
        { type: "email_verified", op: "is", value: true },
      ],
    },
  },
  {
    name: "Regulars stop being Newcomers",
    action: "remove_secondary",
    role: "newcomer",
    from: ["regular"],
    mode: "once",
    durationDays: null,
    conditions: {
      match: "all",
      items: [{ type: "account_age_days", op: "gte", value: 60 }],
    },
  },
  {
    name: "One year in",
    action: "set_primary",
    role: "regular",
    from: ["regular", "newcomer"],
    mode: "once",
    durationDays: null,
    stopProcessing: true,
    conditions: {
      match: "all",
      items: [
        { type: "account_age_days", op: "gte", value: 365 },
        { type: "last_seen", op: "within", value: 30 },
        {
          match: "any",
          items: [
            {
              type: "content_count",
              contentType: FORUM_TOPIC,
              op: "gte",
              value: 20,
            },
            { type: "reactions_given", op: "gte", value: 100 },
          ],
        },
      ],
    },
  },
];

interface SeededGrant {
  /** Set once it is over. */
  ended?: { at: string; reason: "expired" | "revoked" };
  expiresAt: string;
  id: number;
  startsAt: string;
}

interface SeededRule {
  appliedAt: null | string;
  createdAt: string;
  durationDays: null | number;
  id: number;
}

interface RoleAutomationState {
  grants: SeededGrant[];
  rules: SeededRule[];
}

const isoAt = (context: DemoContext, daysAgo: number) =>
  new Date(context.now.getTime() - daysAgo * DAY).toISOString();

/**
 * Gives the role through the API and, when it should be over by now, ends it
 * the same way, so the member gets their previous role back.
 */
const seedGrant = async (
  context: DemoContext,
  state: RoleAutomationState,
  plan: PlannedGrant,
) => {
  const expires = plan.start - plan.days;
  const endedDaysAgo = plan.endedEarly ?? (expires > 0 ? expires : undefined);
  const created = await context.admin.request<{ grantId: number }>(GRANTS, {
    body: {
      // The API only takes an end ahead of now; `backdate` sets the real one.
      expiresAt: isoAt(context, Math.min(expires, -1)),
      note: plan.note ?? null,
      roleId: context.role(plan.role),
      slot: plan.slot,
      userId: context.member(plan.handle).id,
    },
    method: "POST",
  });
  if (!created.ok) {
    context.log(
      `${plan.role} for ${plan.handle}: ${answerOf(created)}; skipping`,
    );

    return;
  }

  const grant: SeededGrant = {
    expiresAt: isoAt(context, expires),
    id: created.data.grantId,
    startsAt: isoAt(context, plan.start),
    ...(endedDaysAgo === undefined
      ? {}
      : {
          ended: {
            at: isoAt(context, endedDaysAgo),
            reason: plan.endedEarly === undefined ? "expired" : "revoked",
          },
        }),
  };
  state.grants.push(grant);
  await context.save();
  if (grant.ended) {
    await context.admin.send(`${GRANTS}/${String(grant.id)}/end`, {
      body: { keep: false },
      method: "POST",
    });
  }
};

const seedRules = async (context: DemoContext, state: RoleAutomationState) => {
  const listed = await context.admin.request<{ rules: { name: string }[] }>(
    `${RULES}/list`,
  );
  if (!listed.ok) {
    context.log(`promotion rules: ${answerOf(listed)}; skipping`);

    return;
  }
  const existing = new Set(listed.data.rules.map(rule => rule.name));
  let promoted = 0;
  for (const plan of DEMO_RULES) {
    if (existing.has(plan.name)) continue;
    const created = await context.admin.request<{ id: number }>(RULES, {
      body: {
        action: plan.action,
        conditions: plan.conditions,
        durationDays: plan.durationDays,
        enabled: plan.applied !== undefined,
        excludeRoleIds: [context.role("restricted")],
        fromRoleIds: plan.from.map(context.role),
        mode: plan.mode,
        name: plan.name,
        roleId: context.role(plan.role),
        stopProcessing: plan.stopProcessing ?? false,
      },
      method: "POST",
    });
    if (!created.ok) {
      // For example a condition on forum topics without the forum installed.
      context.log(`rule "${plan.name}": ${answerOf(created)}; skipping`);
      continue;
    }
    const { id } = created.data;
    state.rules.push({
      appliedAt:
        plan.applied === undefined ? null : isoAt(context, plan.applied),
      createdAt: isoAt(context, (plan.applied ?? 3) + 0.4),
      durationDays: plan.durationDays,
      id,
    });
    await context.save();
    if (plan.applied === undefined) continue;
    promoted += (
      await context.admin.send<{ applied: number }>(
        `${RULES}/${String(id)}/run`,
        { method: "POST" },
      )
    ).applied;
  }
  context.log(
    `promotion rules: ${String(state.rules.length)} (${String(DEMO_RULES.length - state.rules.length)} skipped), ${String(promoted)} members promoted`,
  );
};

/** Dates a grant with its notification and audit entries. */
const backdateGrant = async (
  sql: DemoSql,
  { ended, expiresAt, id, startsAt }: SeededGrant,
) => {
  await sql(
    `update core_users_role_grants
       set "startsAt" = $2::timestamp, "createdAt" = $2::timestamp, "updatedAt" = $2::timestamp,
           "expiresAt" = $3::timestamp
     where id = $1`,
    [id, startsAt, expiresAt],
  );
  await sql(
    `update core_audit_logs
       set "createdAt" = $2::timestamp,
           metadata = metadata || jsonb_build_object('expiresAt', $3::text)
     where action = 'user.role_granted' and metadata->>'grantId' = $1`,
    [String(id), startsAt, expiresAt],
  );
  const key = `role-granted:${String(id)}`;
  await sql(
    `update core_notification_events
       set data = data || jsonb_build_object('expiresAt', $2::text)
     where type = 'core.role_granted' and "idempotencyKey" = $1`,
    [key, expiresAt],
  );
  await backdateNotification(sql, "core.role_granted", key, startsAt);

  if (!ended) return;
  const expired = ended.reason === "expired";
  await sql(
    `update core_users_role_grants
       set "endedAt" = $2::timestamp, "updatedAt" = $2::timestamp, "endReason" = $3::varchar,
           "endedById" = case when $3::varchar = 'expired' then null else "endedById" end
     where id = $1`,
    [id, ended.at, ended.reason],
  );
  await sql(
    `update core_audit_logs
       set "createdAt" = $2::timestamp,
           metadata = metadata || jsonb_build_object('reason', $3::text)
     where action = 'user.role_grant_ended' and metadata->>'grantId' = $1`,
    [String(id), ended.at, ended.reason],
  );
  if (expired) {
    await sql(
      `update core_audit_logs
         set area = 'system', "actorType" = 'system', "actorId" = null, "actorName" = null, "ipAddress" = null
       where action = 'user.role_grant_ended' and metadata->>'grantId' = $1`,
      [String(id)],
    );
  }
};

const backdateRule = async (sql: DemoSql, rule: SeededRule) => {
  await sql(
    `update core_role_promotion_rules set "createdAt" = $2::timestamp, "updatedAt" = $2::timestamp where id = $1`,
    [rule.id, rule.createdAt],
  );
  await sql(
    `update core_audit_logs set "createdAt" = $2::timestamp where action = 'role_promotion.created' and "targetId" = $1`,
    [String(rule.id), rule.createdAt],
  );
  if (rule.appliedAt === null) return;

  const applied = await sql(
    `update core_role_promotion_applications set "appliedAt" = $2::timestamp where "ruleId" = $1 returning "grantId", "userId"`,
    [rule.id, rule.appliedAt],
  );
  for (const { grantId, userId } of applied) {
    if (typeof grantId === "number" && rule.durationDays !== null) {
      await backdateGrant(sql, {
        expiresAt: new Date(
          Date.parse(rule.appliedAt) + rule.durationDays * DAY,
        ).toISOString(),
        id: grantId,
        startsAt: rule.appliedAt,
      });
      continue;
    }
    const events = await sql(
      `select "idempotencyKey" from core_notification_events where type = 'core.role_granted' and "idempotencyKey" like $1`,
      [`role-promoted:${String(rule.id)}:${String(userId)}:%`],
    );
    for (const event of events) {
      await backdateNotification(
        sql,
        "core.role_granted",
        String(event.idempotencyKey),
        rule.appliedAt,
      );
    }
  }
};

const deleteAll = async (
  admin: Client,
  path: string,
  ids: readonly number[],
  label: string,
  log: (line: string) => void,
  refuse: (line: string) => void,
) => {
  let deleted = 0;
  for (const id of ids) {
    const result = await admin.request(`${path}/${String(id)}`, {
      method: "DELETE",
    });
    if (result.ok) deleted++;
    else if (result.status !== 404) {
      refuse(`${label} ${String(id)}: ${answerOf(result)}`);
    }
  }
  log(`${label}s deleted: ${String(deleted)}`);
};

export const roleAutomationDemo = defineDemoModule<RoleAutomationState>({
  id: "roles",
  description: "Temporary roles and promotion rules",
  path: "/admin/core/users/roles/temporary",
  initialState: () => ({ grants: [], rules: [] }),

  seed: async (context, state) => {
    // First, on the roles members start with. They read what members posted,
    // so this module runs after the ones that post.
    await seedRules(context, state);
    for (const plan of DEMO_GRANTS) {
      if (plan.start <= context.days) await seedGrant(context, state, plan);
    }
    context.log(
      `temporary roles: ${String(state.grants.length)} (${String(state.grants.filter(grant => grant.ended).length)} already over)`,
    );
  },

  backdate: async (sql, { grants, rules }) => {
    for (const rule of rules) await backdateRule(sql, rule);
    for (const grant of grants) await backdateGrant(sql, grant);
  },

  cleanup: async (admin, { grants, rules }, log, refuse) => {
    await deleteAll(
      admin,
      RULES,
      rules.map(rule => rule.id),
      "rule",
      log,
      refuse,
    );
    // Accounts the run reused keep existing, so they get their roles back.
    let endedNow = 0;
    for (const { ended, id } of grants) {
      if (ended) continue;
      const result = await admin.request(`${GRANTS}/${String(id)}/end`, {
        body: { keep: false },
        method: "POST",
      });
      if (result.ok) endedNow++;
      // 409: it has already ended.
      else if (result.status !== 404 && result.status !== 409) {
        refuse(`temporary role ${String(id)}: ${answerOf(result)}`);
      }
    }
    log(`temporary roles ended: ${String(endedNow)}`);
  },

  cleanupDatabase: async (sql, { grants, rules }) => {
    // Rules leave the temporary roles they gave behind; end those too.
    const ruleIds = `{${rules.map(rule => String(rule.id)).join(",")}}`;
    const promoted = `select id from core_users_role_grants where source = 'promotion' and "sourceRef" = any($1::text[])`;
    const grantIds = [
      ...grants.map(grant => String(grant.id)),
      ...(await sql(promoted, [ruleIds])).map(row => String(row.id)),
    ];
    // Accounts the run reused would keep "You now have the … role".
    const events = `select id from core_notification_events where type = 'core.role_granted'
      and ("idempotencyKey" = any($1::text[]) or split_part("idempotencyKey", ':', 1) = 'role-promoted' and split_part("idempotencyKey", ':', 2) = any($2::text[]))`;
    const eventParams = [
      `{${grantIds.map(id => `role-granted:${id}`).join(",")}}`,
      ruleIds,
    ];
    await sql(
      `delete from core_notifications where "latestEventId" in (${events})`,
      eventParams,
    );
    await sql(
      `delete from core_notification_events where id in (${events})`,
      eventParams,
    );
    await sql(
      `delete from core_users_secondary_roles where "grantId" in (${promoted})`,
      [ruleIds],
    );
    await sql(`delete from core_users_role_grants where id in (${promoted})`, [
      ruleIds,
    ]);
    await sql(`delete from core_users_role_grants where id = any($1::int[])`, [
      `{${grants.map(grant => String(grant.id)).join(",")}}`,
    ]);
  },
});
