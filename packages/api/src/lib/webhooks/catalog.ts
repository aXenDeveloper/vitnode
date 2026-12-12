import type { ContentEventAction } from "@/content/events";
import type { RegisteredContentType } from "@/content/registry";
import type { EventDefinition } from "@/lib/event-definition";

import {
  CONTENT_WEBHOOK_ACTIONS,
  contentEventActionsOf,
  contentEventDefinitionOf,
} from "@/content/event-definitions";

import { WEBHOOK_ALL_EVENTS_SUFFIX } from "./const";

/** One event an endpoint can subscribe to, as the AdminCP picker lists it. */
export interface WebhookEventEntry {
  /** Set for Content Engine events, so the picker can name the content type. */
  contentType: null | { action: ContentEventAction; id: string };
  /** Translation key of the picker line. */
  description: string;
  name: string;
  /** Payload fields removed unless the endpoint includes personal data. */
  personalFields: string[];
  /** The plugin that owns the event. */
  pluginId: string;
}

/**
 * Every event offered to webhooks (`defineEvent({ webhook })`, plus the
 * Content Engine's created/updated/deleted/published/unpublished events),
 * sorted by plugin and name. Server-side.
 */
export const listWebhookEvents = ({
  contentTypes,
  definitions,
}: {
  contentTypes: readonly RegisteredContentType[];
  definitions: ReadonlyMap<string, EventDefinition>;
}): WebhookEventEntry[] => {
  const contentByName = new Map<
    string,
    { action: ContentEventAction; id: string }
  >();
  for (const { definition } of contentTypes) {
    for (const action of contentEventActionsOf(definition)) {
      if (!CONTENT_WEBHOOK_ACTIONS.has(action)) continue;
      contentByName.set(contentEventDefinitionOf(definition, action).name, {
        action,
        id: definition.id,
      });
    }
  }

  const entries: WebhookEventEntry[] = [];
  for (const definition of definitions.values()) {
    if (!definition.webhook) continue;
    entries.push({
      contentType: contentByName.get(definition.name) ?? null,
      description: definition.webhook.description,
      name: definition.name,
      personalFields: [...(definition.webhook.personalFields ?? [])],
      pluginId: definition.pluginId,
    });
  }

  return entries.sort(
    (a, b) =>
      a.pluginId.localeCompare(b.pluginId) || a.name.localeCompare(b.name),
  );
};

/** Whether an endpoint's `events` selects the event: by name, or with `"<pluginId>:*"`. */
export const isWebhookEventSelected = (
  selected: readonly string[],
  event: Pick<EventDefinition, "name" | "pluginId">,
): boolean =>
  selected.includes(event.name) ||
  selected.includes(`${event.pluginId}${WEBHOOK_ALL_EVENTS_SUFFIX}`);

/**
 * The entries of `selected` that name no webhook event and no plugin with
 * webhook events - what a save refuses.
 */
export const unknownWebhookEvents = (
  selected: readonly string[],
  catalog: readonly WebhookEventEntry[],
): string[] => {
  const names = new Set(catalog.map(entry => entry.name));
  const plugins = new Set(
    catalog.map(entry => `${entry.pluginId}${WEBHOOK_ALL_EVENTS_SUFFIX}`),
  );

  return selected.filter(entry => !names.has(entry) && !plugins.has(entry));
};
