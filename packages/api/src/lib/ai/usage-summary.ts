import type { Context } from "hono";

import { and, eq, gte, inArray, or, sql } from "drizzle-orm";

import type { AiLedger } from "./ledger";

import { core_ai_budget_periods, core_ai_runs } from "../../database/ai";
import { GLOBAL_SCOPE, userDailyScope, userScope } from "./budget";
import {
  formatDecimal,
  formatDecimalOrNull,
  maxDecimal,
  parseDecimal,
} from "./decimal";
import { periodContaining } from "./periods";
import { actionPermissions } from "./registry";
import { AI_USAGE_WARNING_SHARE } from "./usage-tone";

export interface AiUserActionUsage {
  dailyLimit: null | number;
  description: null | string;
  icon: null | string;
  key: string;
  monthPoints: string;
  permissionKey: string;
  title: string;
  usedToday: number;
}

export interface AiUserUsage {
  actions: AiUserActionUsage[];
  enabled: boolean;
  notice: "exhausted" | "near_limit" | "no_allowance" | "none" | "site_paused";
  points: {
    available: null | string;
    reserved: string;
    total: null | string;
    used: string;
  };
  resetsAt: string;
  sitePaused: boolean;
}

export const loadUserAiUsage = async (
  c: Context,
  ledger: AiLedger,
  userId: number,
): Promise<AiUserUsage> => {
  const db = c.get("db");
  const settings = await ledger.loadSettings();
  const now = new Date();
  const month = periodContaining(now, "month", settings.timeZone);
  const day = periodContaining(now, "day", settings.timeZone);

  const userActions = c
    .get("ai")
    .actions()
    .all()
    .filter(action => action.definition.actors.includes("user"));

  const policies = await ledger.resolveUserPolicies({
    permissions: actionPermissions(userActions),
    settings,
    userId,
  });
  const allowance =
    policies.values().next().value ??
    (await ledger.resolveUserPolicy({
      defaultGranted: false,
      permissionKey: "",
      settings,
      userId,
    }));

  const grantedActions = userActions.flatMap(action => {
    const policy = policies.get(action.permissionKey);
    return policy?.granted ? [{ action, policy }] : [];
  });
  const ownScope = userScope(userId);
  const dailyScopes = [
    ...new Set(
      grantedActions.map(({ action }) =>
        userDailyScope(userId, action.permissionKey),
      ),
    ),
  ];
  const budget = core_ai_budget_periods;
  const [settingsByAction, rows, points] = await Promise.all([
    ledger.loadActionSettingsMany(
      grantedActions.map(({ action }) => action.key),
    ),
    db
      .select({
        scopeKey: budget.scopeKey,
        spentAmount: budget.spentAmount,
        reservedAmount: budget.reservedAmount,
      })
      .from(budget)
      .where(
        or(
          and(
            eq(budget.periodStart, month.start),
            inArray(budget.scopeKey, [ownScope, GLOBAL_SCOPE]),
          ),
          and(
            eq(budget.periodStart, day.start),
            inArray(budget.scopeKey, dailyScopes),
          ),
        ),
      ),
    db
      .select({
        actionKey: core_ai_runs.actionKey,
        points: sql<string>`coalesce(sum(${core_ai_runs.chargedPoints}), 0)`,
      })
      .from(core_ai_runs)
      .where(
        and(
          eq(core_ai_runs.actorType, "user"),
          eq(core_ai_runs.userId, userId),
          gte(core_ai_runs.createdAt, month.start),
        ),
      )
      .groupBy(core_ai_runs.actionKey),
  ]);
  const budgets = new Map(rows.map(row => [row.scopeKey, row]));
  const own = budgets.get(ownScope);
  const global = budgets.get(GLOBAL_SCOPE);
  const used = parseDecimal(own?.spentAmount ?? "0");
  const reserved = parseDecimal(own?.reservedAmount ?? "0");
  const total = allowance.monthlyPoints;
  const available =
    total === null ? null : maxDecimal(total - used - reserved, 0n);

  const globalLimit = settings.monthlyBudgetUsd;
  const sitePaused =
    !settings.enabled ||
    (globalLimit !== null &&
      parseDecimal(global?.spentAmount ?? "0") +
        parseDecimal(global?.reservedAmount ?? "0") >=
        globalLimit);

  const monthPointsByAction = new Map(
    points.map(row => [row.actionKey, formatDecimal(parseDecimal(row.points))]),
  );
  const actions: AiUserActionUsage[] = [];
  for (const { action, policy } of grantedActions) {
    const actionSettings = settingsByAction.get(action.key);
    if (actionSettings?.enabled === false) continue;
    const daily = budgets.get(userDailyScope(userId, action.permissionKey));
    actions.push({
      dailyLimit:
        policy.dailyLimit ??
        actionSettings?.dailyLimit ??
        action.definition.defaults.dailyLimit,
      description: action.definition.description,
      icon: action.definition.icon ?? null,
      key: action.key,
      monthPoints: monthPointsByAction.get(action.key) ?? "0",
      permissionKey: action.permissionKey,
      title: action.definition.title,
      usedToday: Number(parseDecimal(daily?.spentAmount ?? "0") / 10n ** 12n),
    });
  }

  let notice: AiUserUsage["notice"] = "none";
  if (total === 0n) notice = "no_allowance";
  else if (sitePaused) notice = "site_paused";
  else if (total !== null && available === 0n) notice = "exhausted";
  else if (
    total !== null &&
    total > 0n &&
    Number(used + reserved) >= Number(total) * AI_USAGE_WARNING_SHARE
  ) {
    notice = "near_limit";
  }

  return {
    actions,
    enabled: settings.enabled,
    notice,
    points: {
      available: formatDecimalOrNull(available),
      reserved: formatDecimal(reserved),
      total: formatDecimalOrNull(total),
      used: formatDecimal(used),
    },
    resetsAt: month.end.toISOString(),
    sitePaused,
  };
};
