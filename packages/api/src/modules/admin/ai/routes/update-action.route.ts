import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import { buildRoute } from "@/builders";
import { core_ai_action_settings } from "@/database/ai";
import {
  DEFAULT_AI_MODEL_CAPABILITIES,
  missingCapabilities,
} from "@/lib/ai/capabilities";
import { auditDiff } from "@/lib/audit/diff";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { json, jsonBody } from "@/modules/openapi";

import { zodAiActionSettingsInput } from "../ai.schema";

export const updateAiActionAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.ai.canManage,
  route: {
    method: "put",
    description:
      "Configure one AI action: switch, model, fallback, limits and editorial instructions.",
    path: "/actions",
    request: {
      body: jsonBody(zodAiActionSettingsInput),
    },
    responses: {
      200: json(z.object({ ok: z.literal(true) }), "Saved"),
      400: { description: "A model lacks a capability the action needs" },
      404: { description: "Unknown action" },
    },
  },
  handler: async c => {
    const { key, ...values } = c.req.valid("json");
    const action = c.get("ai").actions().find(key);
    if (!action) {
      throw new HTTPException(404, { message: "Unknown AI action" });
    }

    const models = c.get("core").ai?.models ?? [];
    for (const modelId of [values.modelId, values.fallbackModelId]) {
      if (modelId === null) continue;
      // Two lookups at most.
      // react-doctor-disable-next-line react-doctor/js-index-maps
      const entry = models.find(model => model.id === modelId);
      const missing = entry
        ? missingCapabilities(
            action.definition.requiredCapabilities,
            entry.capabilities ?? DEFAULT_AI_MODEL_CAPABILITIES,
          )
        : ["configured"];
      if (missing.length > 0) {
        throw new HTTPException(400, {
          message: `Model "${modelId}" cannot run this action (missing: ${missing.join(", ")}).`,
        });
      }
    }

    await c.get("db").transaction(async tx => {
      const [before] = await tx
        .select()
        .from(core_ai_action_settings)
        .where(eq(core_ai_action_settings.actionKey, key))
        .limit(1);
      await tx
        .insert(core_ai_action_settings)
        .values({ actionKey: key, ...values })
        .onConflictDoUpdate({
          set: values,
          target: core_ai_action_settings.actionKey,
        });
      const changes = auditDiff({
        after: values,
        before: before ?? null,
        include: Object.keys(values) as (keyof typeof values)[],
      });
      if (changes) {
        await writeAuditLog(
          c,
          {
            action: "settings.updated",
            changes,
            target: { id: key, label: key, type: "settings" },
          },
          tx,
        );
      }
    });

    return c.json({ ok: true as const }, 200);
  },
});
