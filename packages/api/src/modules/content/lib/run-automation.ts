import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { eq } from "drizzle-orm";

import { automationDue } from "@/content/automation";
import { contentIdFromKey } from "@/content/ids";
import { CONTENT_SYSTEM_ACTOR } from "@/content/server/actor";
import { ruleKey } from "@/content/server/automations";
import { contentDefinitionOf, findContentModel } from "@/content/server/model";
import { core_content_schedules as schedules } from "@/database/content";
import { core_content_automations as rules } from "@/database/content-automations";
import { AUDIT_SYSTEM_ACTOR, withAuditContext } from "@/lib/audit/context";

import { contentScheduleEffectsQueueTask } from "../tasks/content-schedule-effects.task";
import { effectsPayload } from "./execute-content-schedule";

export const runAutomation = async (
  c: Context,
  task: { contentTypeId: string; itemId: string; generation: string },
) => {
  const { contentTypeId, generation } = task;
  const entry = findContentModel(c.get("core").contentModels, contentTypeId);
  if (!entry?.model.editorialService) return;
  const { model, pluginId } = entry;
  const definition = contentDefinitionOf(model);
  if (!definition.editorial.automations) return;
  const itemId = contentIdFromKey(definition.idStrategy, task.itemId);
  if (itemId === null) return;
  const editorial = entry.model.editorialService(c, { pluginId });
  const table: PgTable = model.table;
  const columns = model.columns as Record<string, PgColumn>;
  const scope = ruleKey(contentTypeId, itemId);

  await c.get("db").transaction(async tx => {
    // All paths lock the content first, then the rule. A later edit invalidates old tasks.
    const [row] = await tx
      .select({ status: columns.status })
      .from(table)
      .where(eq(columns.id, itemId))
      .for("update");
    if (row?.status !== "published") return;
    const [rule] = await tx.select().from(rules).where(scope).for("update");
    const now = new Date();
    if (!rule || !rule.dueAt || !automationDue(rule, generation, now)) return;
    const input = { c, tx, itemId, generation };
    await tx.update(rules).set({ dueAt: null, lastRunAt: now }).where(scope);

    if (rule.action !== "expire") {
      const actions = model.automationActions;
      if (!actions || !Object.hasOwn(actions, rule.action)) return;
      const action = actions[rule.action];
      if (!action.when || (await action.when(input))) await action.run(input);
      return;
    }

    // An explicit staff schedule takes precedence over an automatic expiry.
    if ((await editorial.schedules?.pendingForItem(itemId, tx))?.length) return;
    const outcome = await withAuditContext(
      c,
      {
        actor: AUDIT_SYSTEM_ACTOR,
        area: "system",
        correlationId: `automation:${generation}`,
        metadata: { trigger: "automation", scheduledByUserId: rule.ownerId },
      },
      async () =>
        await editorial.unpublish(itemId, { actor: CONTENT_SYSTEM_ACTOR, tx }),
    );
    if (!outcome?.changed) return;
    const [completed] = await tx
      .insert(schedules)
      .values({
        contentTypeId,
        itemId: task.itemId,
        pluginId,
        action: "unpublish",
        createdBy: rule.ownerId,
        scheduledFor: rule.dueAt,
        completedAt: now,
        status: "completed",
      })
      .returning({ id: schedules.id });
    // Search, cache invalidation and events retry independently of the unpublish.
    const effects = effectsPayload({
      claimed: {
        id: completed.id,
        createdBy: rule.ownerId,
        itemId,
        action: "unpublish",
      },
      definition,
      outcome,
      pluginId,
    });
    await c
      .get("queue")
      .dispatch(contentScheduleEffectsQueueTask, effects, { tx });
  });
};
