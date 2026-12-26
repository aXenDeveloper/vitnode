import type { ApiPluginContract } from "@vitnode/api/lib/plugin";

import { definePersonalData } from "@vitnode/api/lib/personal-data";
import { buildApiPlugin } from "@vitnode/api/lib/plugin";
import { eq } from "drizzle-orm";

import { buildModule, earnedEvent, settingsChangedEvent } from "./api/builders";
import { achievementRoutes } from "./api/routes";
import { achievement_progress as progress } from "./database/achievements";
import { manifest } from "./manifest.gen";
import { collectRules, type AchievementRule } from "./rules";
import { staffPermissions } from "./staff-permissions";

/**
 * Install first-party achievements and the rules exported by other plugins.
 * @throws When a registration collides with another badge id.
 * @example achievementsApiPlugin({rules: [courseGraduate]})
 */
export const achievementsApiPlugin = ({
  rules: extra = [],
}: { rules?: readonly AchievementRule[] } = {}) => {
  const rules = collectRules(extra);
  const routes = achievementRoutes(rules.map(rule => rule.definition));
  return buildApiPlugin({
    manifest,
    eventDefinitions: [earnedEvent, settingsChangedEvent],
    modules: [
      buildModule({
        name: "badges",
        routes: [routes.mine],
        events: rules.map(rule => rule.listener),
      }),
      buildModule({ name: "admin", routes: [routes.list, routes.edit] }),
    ],
    permissionStaff: staffPermissions,
    personalData: definePersonalData({
      export: async ({ c, userId }) => ({
        achievements: (
          await c
            .get("db")
            .select()
            .from(progress)
            .where(eq(progress.userId, userId))
        ).map(({ ruleId, evidence, earnedAt }) => ({
          ruleId,
          earnedAt,
          progress: earnedAt ? null : evidence.length,
        })),
      }),
      erase: async ({ tx, userId }) => {
        await tx.delete(progress).where(eq(progress.userId, userId));
      },
    }),
  });
};

export type VitNodeApiPlugin = ApiPluginContract<
  ReturnType<typeof achievementsApiPlugin>
>;
