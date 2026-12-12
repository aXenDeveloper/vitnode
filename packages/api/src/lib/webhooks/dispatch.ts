import type { Context } from "hono";

import { randomUUID } from "node:crypto";

import type { EventDefinition } from "@/lib/event-definition";
import type { EnvVitNode } from "@/middlewares/global.middleware";
import type { EventActor, EventEnvelope } from "@/models/events";

import { core_webhook_deliveries } from "@/database/webhooks";
import { runAfterResponse } from "@/lib/after-response";
import { processQueueTasksByIds } from "@/modules/queue/lib/process-queue-tasks";
import { webhookDeliverTask } from "@/modules/webhooks/tasks/deliver.task";

import { isWebhookEventSelected } from "./catalog";
import { getWebhookSubscriptions } from "./subscriptions";

/** The JSON body of every webhook request. */
export interface WebhookBody {
  actor: EventActor;
  /** The event's payload, without its personal fields unless the endpoint opted in. */
  data: Record<string, unknown>;
  /** The emitted envelope's id: the same for every endpoint the event went to. */
  eventId: string;
  /** The plugin that owns the event. */
  plugin: string;
  /** When the event happened, ISO 8601. */
  timestamp: string;
  /** The event name, e.g. `"user.created"`. */
  type: string;
}

/** The request body for one event, as sent to an endpoint with or without personal data. */
export const buildWebhookBody = ({
  definition,
  envelope,
  includePersonalData,
}: {
  definition: Pick<EventDefinition, "name" | "pluginId" | "webhook">;
  envelope: Pick<EventEnvelope, "actor" | "emittedAt" | "eventId" | "payload">;
  includePersonalData: boolean;
}): string => {
  const data: Record<string, unknown> =
    envelope.payload && typeof envelope.payload === "object"
      ? { ...envelope.payload }
      : {};
  if (!includePersonalData) {
    for (const field of definition.webhook?.personalFields ?? []) {
      delete data[field];
    }
  }
  const body: WebhookBody = {
    type: definition.name,
    eventId: envelope.eventId,
    plugin: definition.pluginId,
    timestamp: envelope.emittedAt.toISOString(),
    actor: envelope.actor,
    data,
  };

  return JSON.stringify(body);
};

/** Runs freshly queued deliveries once the response is out; the queue worker covers anything left. */
export const deliverWebhooksAfterResponse = (
  c: Context,
  queueIds: number[],
): void => {
  if (queueIds.length === 0) return;

  runAfterResponse(
    c,
    processQueueTasksByIds(c as Context<EnvVitNode>, queueIds).catch(
      async (error: unknown) => {
        await c
          .get("log")
          .warn(
            `[Webhooks] Immediate delivery deferred to the queue: ${error instanceof Error ? error.message : String(error)}`,
          );
      },
    ),
  );
};

/**
 * Queues one delivery per enabled endpoint that picked the event, and starts
 * them once the response is out. Called by `emit()` for events with a
 * `webhook` option, after validation. An event no endpoint picked costs one
 * cache read. Server-only.
 */
export const dispatchWebhookEvent = async (
  c: Context,
  definition: EventDefinition,
  envelope: EventEnvelope,
): Promise<void> => {
  const subscriptions = (await getWebhookSubscriptions(c)).filter(
    subscription => isWebhookEventSelected(subscription.events, definition),
  );
  if (subscriptions.length === 0) return;

  const bodies = new Map<boolean, string>();
  const bodyFor = (includePersonalData: boolean): string => {
    let body = bodies.get(includePersonalData);
    if (body === undefined) {
      body = buildWebhookBody({ definition, envelope, includePersonalData });
      bodies.set(includePersonalData, body);
    }

    return body;
  };

  const rows = subscriptions.map(subscription => ({
    body: bodyFor(subscription.includePersonalData),
    eventId: envelope.eventId,
    eventName: definition.name,
    id: randomUUID(),
    status: "pending" as const,
    webhookId: subscription.id,
  }));
  await c.get("db").insert(core_webhook_deliveries).values(rows);

  const queued = await Promise.all(
    rows.map(
      async row =>
        await c
          .get("queue")
          .dispatch(
            webhookDeliverTask,
            { deliveryId: row.id },
            { dedupeKey: `webhook-delivery:${row.id}` },
          ),
    ),
  );
  deliverWebhooksAfterResponse(
    c,
    queued.flatMap(({ id }) => (id === null ? [] : [id])),
  );
};
