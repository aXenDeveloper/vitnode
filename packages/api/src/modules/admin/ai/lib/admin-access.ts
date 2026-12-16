import type { Context } from "hono";
import type { z } from "zod";

import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { AdminAccessPolicy } from "@/lib/admin-access";
import type { zodAiRunBody } from "@/lib/ai/run.schema";

import { core_ai_runs } from "@/database/ai";
import { requireAdminUser } from "@/lib/admin-access";

import { assertCanEditContentItem } from "./assert-can-edit-content-item";

/**
 * Assist, stream and estimate: the very decision a run makes first (the
 * action's user policy and its own `authorize` on the resource), made before
 * anything is reserved, streamed or charged. Provider and quota limits stay
 * inside the AI service.
 */
export const aiAssistAccess: AdminAccessPolicy = {
  authorize: async (c: Context) => {
    const body = c.req.valid("json" as never) as z.infer<typeof zodAiRunBody>;

    return await c.get("ai").authorize({
      ...body,
      resource: body.resource ?? undefined,
    });
  },
  id: "ai.assist",
  kind: "custom",
};

/**
 * Feedback on a run: only the administrator's own successful run. Anything
 * else is `404`, as before; the update keeps the same predicate.
 */
export const aiRunFeedbackAccess: AdminAccessPolicy = {
  authorize: async (c: Context) => {
    const userId = requireAdminUser(c).id;
    const { id } = c.req.valid("param" as never) as { id: number };
    const [run] = await c
      .get("db")
      .select({ id: core_ai_runs.id })
      .from(core_ai_runs)
      .where(
        and(
          eq(core_ai_runs.id, id),
          eq(core_ai_runs.userId, userId),
          eq(core_ai_runs.status, "succeeded"),
        ),
      )
      .limit(1);
    if (!run) throw new HTTPException(404, { message: "AI run not found" });

    return true;
  },
  id: "ai.run-feedback",
  kind: "custom",
};

/**
 * Translation sources follow the content item they describe: the
 * administrator must be able to edit that item, whichever locale.
 */
export const aiTranslationSourcesAccess = (
  target: "json" | "query",
): AdminAccessPolicy => ({
  authorize: async (c: Context) => {
    const { contentTypeId, itemId } = c.req.valid(target as never) as {
      contentTypeId: string;
      itemId: number | string;
    };
    await assertCanEditContentItem(c, contentTypeId, itemId);

    return true;
  },
  id: `ai.translation-sources.${target === "json" ? "update" : "read"}`,
  kind: "custom",
});
