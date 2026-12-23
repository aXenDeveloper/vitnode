import type { Context } from "hono";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LocalEventsAdapter } from "@/adapters/events/local";
import { defineContentType } from "@/content/define";
import { field } from "@/content/fields";
import { buildEventListener } from "@/lib/events";
import { parseJsonWire } from "@/lib/json-wire";
import { buildModule } from "@/lib/module";
import { buildApiPlugin } from "@/lib/plugin";
import { EventsModel } from "@/models/events";
import {
  configurePageCacheStore,
  createMemoryPageCacheStore,
  resetPageCacheStore,
} from "@/page-cache/store.server";
import { testManifest } from "@/tests/manifest";

import {
  contentEvent,
  contentEventActionsOf,
  contentEventDefinitionOf,
} from "./event-definitions";
import { emitContentEvent } from "./server/emit";

const serialType = defineContentType({
  id: "eventstest.serial",
  tableName: "events_test_serial",
  fields: {
    title: field.text({ required: true, maxLength: 100 }),
    body: field.textarea({ nullable: true }),
  },
  publication: true,
});

const uuidType = defineContentType({
  id: "eventstest.uuid",
  tableName: "events_test_uuid",
  idStrategy: "uuid",
  fields: { title: field.text({ required: true, maxLength: 100 }) },
});

const taggedType = defineContentType({
  id: "eventstest.tagged",
  tableName: "events_test_tagged",
  fields: {
    title: field.text({ required: true, maxLength: 100 }),
    slug: field.slug({ source: "title" }),
  },
  publication: true,
  publicApi: { path: "tagged", fields: ["id", "title", "slug"] },
  tags: true,
});

const ownedType = defineContentType({
  id: "eventstest.owned",
  tableName: "events_test_owned",
  fields: { title: field.text({ required: true, maxLength: 100 }) },
});

const parse = async (event: { payload: unknown }, payload: unknown) =>
  await parseJsonWire(
    (event as { payload: Parameters<typeof parseJsonWire>[0] }).payload,
    payload,
    "payload",
  );

const archivedType = defineContentType({
  id: "eventstest.archived",
  tableName: "events_test_archived",
  fields: {
    author: field.user({ historicalAttribution: true }),
    editor: field.user(),
  },
});

describe("contentEvent", () => {
  it("announces an attribution only for the fields that opted in", async () => {
    const changed = contentEvent(archivedType, "attribution_changed");
    const of = (definition: Parameters<typeof contentEventActionsOf>[0]) =>
      contentEventActionsOf(definition).includes("attribution_changed");

    expect(of(archivedType)).toBe(true);
    expect(of(serialType)).toBe(false);
    await expect(
      parse(changed, { contentId: 1, field: "author" }),
    ).resolves.toMatchObject({ success: true });
    await expect(
      parse(changed, { contentId: 1, field: "editor" }),
    ).resolves.toMatchObject({ success: false });
  });

  it("returns one stable definition per content type and action", () => {
    const created = contentEvent(serialType, "created");

    expect(contentEvent(serialType, "created")).toBe(created);
    expect(contentEventDefinitionOf(serialType, "created")).toBe(created);
    expect(contentEvent(serialType, "deleted")).not.toBe(created);
    expect(created.name).toBe("content.eventstest.serial.created");
  });

  it("is owned by the plugin that registers the content type", () => {
    const created = contentEvent(ownedType, "created");
    expect(created.pluginId).toBe("@vitnode/core");

    const plugin = buildApiPlugin({
      manifest: testManifest("@vitnode/events-test"),
      modules: [
        buildModule({
          pluginId: "@vitnode/events-test",
          name: "content",
          routes: [],
          contentTypes: [ownedType],
        }),
      ],
    });

    expect(created.pluginId).toBe("@vitnode/events-test");
    expect(plugin.eventDefinitions).toEqual(
      expect.arrayContaining([
        created,
        contentEvent(ownedType, "updated"),
        contentEvent(ownedType, "deleted"),
      ]),
    );
    expect(plugin.eventDefinitions?.map(event => event.name)).not.toContain(
      "content.eventstest.owned.published",
    );
  });

  it.each([
    [serialType, 7, true],
    [serialType, "7", false],
    [uuidType, "0b9b2c4e-7d1f-4f6a-9d39-3c3e1f6f8a10", true],
    [uuidType, 7, false],
  ] as const)(
    "types contentId by the id strategy (%#)",
    async (type, contentId, ok) => {
      const parsed = await parse(contentEvent(type, "deleted"), { contentId });

      expect(parsed.success).toBe(ok);
    },
  );

  it.each([
    [["title"], true],
    [["body", "title"], true],
    [["title.en"], true],
    [[], true],
    [["slug"], false],
    [["titles"], false],
  ])(
    "checks changedFields %j against the type's own fields",
    async (changedFields, ok) => {
      const parsed = await parse(contentEvent(serialType, "updated"), {
        changedFields,
        contentId: 1,
      });

      expect(parsed.success).toBe(ok);
    },
  );

  it.each([
    [serialType, false],
    [taggedType, true],
  ])("accepts a tags change only on a type with tags", async (type, ok) => {
    const parsed = await parse(contentEvent(type, "updated"), {
      changedFields: ["tags"],
      contentId: 1,
    });

    expect(parsed.success).toBe(ok);
  });

  it("passes undeclared extras through", async () => {
    const parsed = await parse(contentEvent(serialType, "deleted"), {
      contentId: 1,
      version: 3,
    });

    expect(parsed).toMatchObject({
      data: { contentId: 1, version: 3 },
      success: true,
    });
  });
});

describe("emitContentEvent", () => {
  beforeEach(() => {
    configurePageCacheStore(createMemoryPageCacheStore(), { maxLifetime: 60 });
  });

  afterEach(() => {
    resetPageCacheStore();
  });

  const contextWith = (handler: (payload: unknown) => void) => {
    const values: Record<string, unknown> = {
      core: {
        events: {
          adapter: LocalEventsAdapter(),
          listeners: [
            {
              ...buildEventListener({
                event: contentEvent(serialType, "published"),
                name: "announce",
                handler: (_c, payload) => {
                  handler(payload);
                },
              }),
              module: "content",
              pluginId: "@vitnode/listener",
            },
          ],
        },
      },
      log: { error: vi.fn().mockResolvedValue(undefined) },
    };
    const c = { get: (key: string) => values[key] } as unknown as Context;
    values.events = new EventsModel(c);

    return c;
  };

  it("sends a Date as an ISO string and hands listeners a Date", async () => {
    const handler = vi.fn();
    const publishedAt = new Date("2026-11-11T10:00:00.000Z");

    const result = await emitContentEvent(
      contextWith(handler),
      serialType,
      "published",
      { contentId: 3, publishedAt },
    );

    expect(result.failures).toEqual([]);
    expect(handler).toHaveBeenCalledWith({ contentId: 3, publishedAt });
  });

  it("reports a payload that does not match the content type instead of throwing after the commit", async () => {
    const handler = vi.fn();

    const result = await emitContentEvent(
      contextWith(handler),
      serialType,
      "published",
      { contentId: "3" as unknown as number, publishedAt: new Date() },
    );

    expect(result.delivered).toBe(0);
    expect(result.failures).toEqual([
      expect.objectContaining({
        listener: contentEvent(serialType, "published").name,
        module: "validation",
      }),
    ]);
    expect(result.failures[0]?.error).not.toContain('"3"');
    expect(handler).not.toHaveBeenCalled();
  });
});
