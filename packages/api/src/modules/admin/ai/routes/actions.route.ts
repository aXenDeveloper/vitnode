import { z } from "zod";

import { buildRoute } from "@/builders";
import { core_ai_action_settings } from "@/database/ai";
import {
  DEFAULT_AI_MODEL_CAPABILITIES,
  missingCapabilities,
} from "@/lib/ai/capabilities";
import { projectAiAction } from "@/lib/ai/registry";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";

import { zodAiAction } from "../ai.schema";

export const listAiActionsAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.ai.canView,
  route: {
    method: "get",
    description:
      "Every plugin's AI actions with their settings and compatible models.",
    path: "/actions",
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({ actions: z.array(zodAiAction) }),
          },
        },
        description: "AI actions",
      },
    },
  },
  handler: async c => {
    const models = c.get("core").ai?.models ?? [];
    const rows = await c.get("db").select().from(core_ai_action_settings);

    const settingsByAction = new Map(rows.map(row => [row.actionKey, row]));
    return c.json(
      {
        actions: c
          .get("ai")
          .actions()
          .all()
          .map(action => {
            const metadata = projectAiAction(action);
            const row = settingsByAction.get(action.key);

            return {
              ...metadata,
              compatibleModelIds: models
                .filter(
                  entry =>
                    missingCapabilities(
                      action.definition.requiredCapabilities,
                      entry.capabilities ?? DEFAULT_AI_MODEL_CAPABILITIES,
                    ).length === 0,
                )
                .map(entry => entry.id),
              settings: {
                dailyLimit: row?.dailyLimit ?? null,
                enabled: row?.enabled ?? true,
                fallbackModelId: row?.fallbackModelId ?? null,
                instructions: row?.instructions ?? null,
                maxInputCharacters: row?.maxInputCharacters ?? null,
                maxOutputTokens: row?.maxOutputTokens ?? null,
                maxRetries: row?.maxRetries ?? null,
                maxSteps: row?.maxSteps ?? null,
                modelId: row?.modelId ?? null,
                timeoutMs: row?.timeoutMs ?? null,
              },
            };
          }),
      },
      200,
    );
  },
});
