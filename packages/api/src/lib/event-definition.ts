import type { z } from "zod";

import type { JsonWireObjectCheck } from "./json-wire";

/**
 * Offers an event to outgoing webhooks: admins can pick it for an endpoint in
 * AdminCP -> System -> Webhooks, and every emit is POSTed to the endpoints
 * that picked it. Leave it out for internal events (cache invalidation,
 * presence) and for events whose payload must not leave the site.
 */
export interface EventWebhookOptions {
  /**
   * Translation key of the line shown in the AdminCP event picker, e.g.
   * `"@vitnode/blog.webhooks.events.post_pinned"`. The screen loads each
   * plugin's `webhooks` messages, so keep the key under that subtree.
   */
  readonly description: string;
  /**
   * Top-level payload fields with personal data (an email address, an IP).
   * Removed from the request body unless the endpoint has "Include personal
   * data" on.
   */
  readonly personalFields?: readonly string[];
}

/**
 * A schema-defined event: its name, owning plugin and payload schema, as
 * `defineEvent` returns it. Emit it with `c.get("events").emit(event, payload)`
 * and listen with `buildEventListener({ event, name, handler })`.
 */
export interface EventDefinition<
  Plugin extends string = string,
  Name extends string = string,
  Schema extends z.ZodType = z.ZodType,
> {
  readonly name: Name;
  readonly payload: Schema;
  readonly pluginId: Plugin;
  /** Set when the event can be sent to outgoing webhooks. */
  readonly webhook?: EventWebhookOptions;
}

/** What `emit(event, payload)` accepts: the schema's input. */
export type EventInput<Event extends EventDefinition> = z.input<
  Event["payload"]
>;

/** What listeners receive: the schema's output. */
export type EventPayload<Event extends EventDefinition> = z.output<
  Event["payload"]
>;

export interface EventDefinitionOptions<
  Plugin extends string,
  Name extends string,
  Schema extends z.ZodType,
> {
  /** The event name listeners match on, e.g. `"blog.post.deleted"`. Prefix it with your plugin. */
  name: Name;
  /**
   * Validates every emit before any listener runs; listeners get its output.
   * Its input must be a JSON object, so an external adapter can carry it.
   */
  payload: JsonWireObjectCheck<Schema> & Schema;
  /** The owning plugin's id. `bindApiPlugin(manifest).defineEvent` fills it in. */
  pluginId: Plugin;
  /** Offers the event to outgoing webhooks. Off by default. */
  webhook?: EventWebhookOptions;
}

const EVENT_NAME = /^[A-Za-z0-9][\w.:/@-]{0,199}$/;

/**
 * Thrown by `emit(event, payload)` when the payload is not JSON or the schema
 * rejects it. No listener ran and nothing reached the adapter. The message
 * names paths and issue codes, never values.
 */
export class EventPayloadValidationError extends Error {
  constructor(event: string, reason: string) {
    super(`Event "${event}" was not emitted: invalid payload - ${reason}`);
    this.name = "EventPayloadValidationError";
    this.event = event;
    this.reason = reason;
  }

  readonly event: string;
  readonly reason: string;
}

/**
 * Thrown when two different definitions claim one event name, when a plugin
 * registers another plugin's definition in `buildApiPlugin({ eventDefinitions })`,
 * or by `defineEvent` for an invalid name.
 */
export class EventDefinitionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EventDefinitionError";
  }
}

/**
 * Declares an event with a payload schema. Emits are validated before any
 * listener runs, and listeners receive the schema's output.
 *
 * Use the plugin-bound `defineEvent` from your `src/api/builders.ts`, which
 * fills in `pluginId`, and register every definition the plugin owns with
 * `buildApiPlugin({ eventDefinitions })`. Keep definitions in their own file,
 * free of handlers and database code, so other plugins can import them to
 * listen. Content Engine events are defined for you: `contentEvent()`.
 * Server-side.
 *
 * @throws {EventDefinitionError} For an invalid name.
 *
 * @example
 * ```ts
 * // src/api/events.ts
 * import { z } from "zod";
 *
 * import { defineEvent } from "@/builders";
 *
 * export const noteArchivedEvent = defineEvent({
 *   name: "site-notes.note.archived",
 *   payload: z.object({ noteId: z.number().int().positive() }),
 * });
 *
 * // src/api/plugin.ts: buildApiPlugin({ manifest, eventDefinitions: [noteArchivedEvent] })
 *
 * // in a route:
 * await c.get("events").emit(noteArchivedEvent, { noteId: 3 });
 * ```
 */
export const defineEvent = <
  const Plugin extends string,
  const Name extends string,
  Schema extends z.ZodType,
>({
  name,
  payload,
  pluginId,
  webhook,
}: EventDefinitionOptions<Plugin, Name, Schema>): EventDefinition<
  Plugin,
  Name,
  Schema
> => {
  if (!EVENT_NAME.test(name)) {
    throw new EventDefinitionError(
      `Event "${name}" of "${pluginId}": the name may use letters, digits and . _ - : / @, up to 200 characters.`,
    );
  }

  return Object.freeze(
    webhook
      ? {
          name,
          payload,
          pluginId,
          webhook: Object.freeze({
            ...webhook,
            personalFields: Object.freeze([...(webhook.personalFields ?? [])]),
          }),
        }
      : { name, payload, pluginId },
  );
};

/**
 * Collects the event definitions an installation knows - registered with
 * `buildApiPlugin({ eventDefinitions })` or referenced by a listener -
 * keyed by name, without running anything. Two different definitions for one
 * name, or a plugin registering another plugin's definition, throw.
 *
 * @throws {EventDefinitionError}
 */
export const collectEventDefinitions = (
  plugins: readonly {
    eventDefinitions?: readonly EventDefinition[];
    events?: readonly { definition: EventDefinition }[];
    pluginId: string;
  }[],
): Map<string, EventDefinition> => {
  const byName = new Map<string, EventDefinition>();
  const add = (definition: EventDefinition, where: string) => {
    const previous = byName.get(definition.name);
    if (previous === undefined) {
      byName.set(definition.name, definition);

      return;
    }
    if (
      previous !== definition &&
      (previous.payload !== definition.payload ||
        previous.pluginId !== definition.pluginId)
    ) {
      throw new EventDefinitionError(
        `Two different definitions claim the event "${definition.name}" (from "${previous.pluginId}" and "${definition.pluginId}", the second ${where}). Import the owning plugin's definition instead of defining it again, or rename one.`,
      );
    }
  };

  for (const plugin of plugins) {
    for (const definition of plugin.eventDefinitions ?? []) {
      if (definition.pluginId !== plugin.pluginId) {
        throw new EventDefinitionError(
          `Plugin "${plugin.pluginId}" registers the event "${definition.name}", which "${definition.pluginId}" defines. Register a definition only in its own plugin; listen to it with buildEventListener instead.`,
        );
      }
      add(definition, `registered by "${plugin.pluginId}"`);
    }
  }
  for (const plugin of plugins) {
    for (const listener of plugin.events ?? []) {
      add(listener.definition, `used by a listener of "${plugin.pluginId}"`);
    }
  }

  return byName;
};
