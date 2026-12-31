import type { Context } from "hono";

import { and, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";

import type { ContentId } from "../ids";
import type { ContentRevisionOperation } from "../revisions";
import type { ContentDatabase } from "./service";

import { core_content_automations as rules } from "../../database/content-automations";
import { contentAutomationTask } from "../../modules/content/tasks/content-automation.task";
import { automationTimer } from "../automation";
import { contentIdKey } from "../ids";

/** A trusted plugin action runs inside the transaction that consumes its timer. */
export interface ContentAutomationAction {
  /** Label for the AdminCP action picker. */
  label: string;
  /** Optional language overrides for the action label. */
  labels?: Record<string, string>;
  /** Guard before running. A false result consumes this occurrence. */
  when?: (input: AutomationInput) => Promise<boolean>;
  /** Use tx for writes or dispatch a durable queue task with tx. */
  run: (input: AutomationInput) => Promise<void>;
}

interface AutomationInput {
  tx: ContentDatabase;
  c: Context;
  itemId: ContentId;
  generation: string;
}

export const ruleKey = (contentTypeId: string, itemId: ContentId) =>
  and(
    eq(rules.contentTypeId, contentTypeId),
    eq(rules.itemId, contentIdKey(itemId)),
  );

export const armRule = async (
  c: Context,
  tx: ContentDatabase,
  contentTypeId: string,
  itemId: ContentId,
  days: number | null,
) => {
  const generation = randomUUID();
  const dueAt = days === null ? null : new Date(Date.now() + days * 86_400_000);
  await tx
    .update(rules)
    .set({ generation, dueAt })
    .where(ruleKey(contentTypeId, itemId));
  if (dueAt) {
    await c.get("queue").dispatch(
      contentAutomationTask,
      {
        contentTypeId,
        itemId: contentIdKey(itemId),
        generation,
      },
      { tx, availableAt: dueAt },
    );
  }
};

export const onAutomationRevision = async (
  c: Context,
  tx: ContentDatabase,
  contentTypeId: string,
  itemId: ContentId,
  operation: ContentRevisionOperation,
  status: unknown,
) => {
  const scope = ruleKey(contentTypeId, itemId);
  if (operation === "delete") {
    await tx.delete(rules).where(scope);
    return;
  }
  const [rule] = await tx.select().from(rules).where(scope).for("update");
  if (!rule) return;
  const decision = automationTimer(rule.trigger, operation, status);
  if (decision === "restart" || (decision === "cancel" && rule.dueAt)) {
    await armRule(
      c,
      tx,
      contentTypeId,
      itemId,
      decision === "restart" ? rule.days : null,
    );
  }
};
