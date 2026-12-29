import type { Table } from "drizzle-orm";
import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it, vi } from "vitest";

import type { AutoTranslateResponse } from "@/content/auto-translate/schemas";
import type { RichTextDocument } from "@/content/rich-text/document";

import { AUTO_TRANSLATE_COOKIE } from "@/content/auto-translate/schemas";
import { autoTranslateSource } from "@/content/auto-translate/segments";
import { sha256Hex } from "@/content/auto-translate/sha256";
import { autoTranslateFingerprint } from "@/content/auto-translate/source-hash";
import { defineContentType } from "@/content/define";
import { field } from "@/content/fields";
import { createContentModel } from "@/content/server/model";
import {
  core_content_ai_translation_jobs,
  core_content_ai_translations,
  core_content_language_detections,
  core_content_translation_settings,
} from "@/database/content-translations";
import { core_languages } from "@/database/languages";
import { core_queue } from "@/database/queue";
import { core_users } from "@/database/users";
import { AiError } from "@/lib/ai/errors";
import * as budget from "@/lib/content-translation/budget";
import { LANGUAGE_DETECTOR_VERSION } from "@/lib/content-translation/language";
import { QueueModel } from "@/models/queue";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";

import { contentTranslateQueueTask } from "../tasks/content-translate.task";
import {
  autoTranslateLookupRoute,
  autoTranslatePreferenceRoute,
  autoTranslateRequestRoute,
  autoTranslateSettingsRoute,
} from "./translations.routes";

const noteType = defineContentType({
  id: "test.translated-note",
  tableName: "test_translated_notes",
  publication: true,
  visibility: true,
  autoTranslate: {
    fields: ["summary", "body"],
    languageFrom: { summary: "body" },
  },
  fields: {
    title: field.text({ required: true, maxLength: 200 }),
    slug: field.slug({ source: "title" }),
    summary: field.richText({ required: true }),
    body: field.richText({ required: true }),
  },
  publicApi: {
    path: "translated-notes",
    fields: ["id", "title", "slug", "summary", "body", "publishedAt"],
  },
});
const notes = createContentModel(noteType);

const NOTE = { PUBLISHED: 1, DRAFT: 2, HIDDEN: 3, SCHEDULED: 4 } as const;
const MEMBER = 5;
const doc = (text: string): RichTextDocument => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const BODY = doc(
  "Po aktualizacji nie mogę się zalogować na telefonie, czy ktoś wie co jest nie tak?",
);
const TITLE = "Problem z logowaniem";
const SUMMARY = doc(TITLE);
const LIVE = new Date("2026-09-01T10:00:00.000Z");

const note = (id: number, extra: Record<string, unknown> = {}) => ({
  body: BODY,
  createdAt: LIVE,
  hiddenAt: null,
  id,
  publishedAt: LIVE,
  slug: `note-${id}`,
  status: "published",
  summary: SUMMARY,
  title: TITLE,
  updatedAt: LIVE,
  ...extra,
});

const fingerprintOf = (name: "body" | "summary") =>
  autoTranslateFingerprint({
    field: name,
    value: name === "body" ? BODY : SUMMARY,
  });

const createWorld = ({ enabled = true }: { enabled?: boolean } = {}) => {
  const memory = createMemoryDb([
    [
      notes.table,
      [
        note(NOTE.PUBLISHED),
        note(NOTE.DRAFT, { publishedAt: null, status: "draft" }),
        note(NOTE.HIDDEN, { hiddenAt: LIVE }),
        note(NOTE.SCHEDULED, { publishedAt: new Date("2999-01-01") }),
      ],
    ],
    [
      core_content_translation_settings,
      [
        {
          enabled,
          id: 1,
          locales: ["en", "pl"],
          monthlyBudgetUsd: "5",
          retentionDays: 30,
          userHourlyLimit: 100,
        },
      ],
    ],
    [
      core_languages,
      [
        { code: "en", id: 1, name: "English" },
        { code: "pl", id: 2, name: "Polski" },
      ],
    ],
    [
      core_content_ai_translations,
      [
        {
          contentTypeId: noteType.id,
          field: "summary",
          id: 1,
          recordId: String(NOTE.PUBLISHED),
          sourceFingerprint: fingerprintOf("summary"),
          sourceLocale: "pl",
          targetKind: "content",
          targetLocale: "en",
          value: doc("Login problem"),
        },
      ],
    ],
    [core_content_ai_translation_jobs, []],
    [core_content_language_detections, []],
    [
      core_users,
      [
        {
          autoTranslateContent: null,
          avatarColor: "000000",
          email: "member@example.com",
          id: MEMBER,
          name: "Member",
          nameCode: "member",
          roleId: 3,
        },
      ],
    ],
  ] as [Table, readonly object[]][]);

  const runAsSystem =
    vi.fn<
      (request: {
        idempotencyKey: string;
        input: { repair: boolean };
      }) => Promise<unknown>
    >();
  const sendToUser = vi.fn();
  const cache = createTestCache();
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    const header = c.req.header("x-user");
    const values: Record<string, unknown> = {
      queue: new QueueModel(c as Context),
      realtime: { sendToUser },
      log: { error: vi.fn(), warn: vi.fn() },
      ai: {
        runAsSystem,
        estimateAsSystem: async () =>
          await Promise.resolve({ maxUsd: "0.001" }),
        ledger: () => ({
          loadActionSettings: async () => await Promise.resolve(null),
          loadSettings: async () =>
            await Promise.resolve({ enabled: true, systemConcurrency: 2 }),
        }),
      },
      cache,
      core: {
        queue: [contentTranslateQueueTask],
        ai: {
          models: [
            {
              capabilities: ["text", "structured-output"],
              id: "translator",
              model: "test/translator",
              pricing: {
                rates: { inputPerMillion: "1", outputPerMillion: "1" },
              },
            },
          ],
        },
        authorization: { cookieDomain: undefined, cookieSecure: false },
        contentModels: [{ model: notes, pluginId: "@vitnode/example" }],
      },
      db: memory.db,
      events: {
        emit: async () => await Promise.resolve({ failures: [] }),
      },
      user: header ? { id: Number(header), roleId: 3 } : null,
    };
    for (const [key, value] of Object.entries(values)) {
      c.set(key as never, value as never);
    }
    await next();
  });
  for (const { handler, route } of [
    autoTranslateSettingsRoute,
    autoTranslatePreferenceRoute,
    autoTranslateLookupRoute,
    autoTranslateRequestRoute,
  ]) {
    app.openapi(route as never, handler as never);
  }

  const send = async (
    method: string,
    path: string,
    {
      body,
      cookie,
      user,
    }: { body?: unknown; cookie?: string; user?: number } = {},
  ) =>
    await app.request(path, {
      method,
      headers: {
        "content-type": "application/json",
        ...(cookie === undefined ? {} : { cookie }),
        ...(user === undefined ? {} : { "x-user": String(user) }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  return { memory, send, runAsSystem, sendToUser };
};

const itemsFor = (ids: (number | string)[]) =>
  ids.map(id => ({
    contentTypeId: noteType.id,
    fields: [{ name: "summary" }, { name: "body" }],
    id,
  }));

const fieldsOf = (body: AutoTranslateResponse, id: number | string) =>
  body.items.find(item => item.id === String(id))?.fields;

describe("POST /translations/lookup", () => {
  it.each([
    ["a draft", NOTE.DRAFT],
    ["a hidden record", NOTE.HIDDEN],
    ["a scheduled record", NOTE.SCHEDULED],
    ["an unknown record", 999],
  ])("answers %s exactly like a missing one", async (_case, id) => {
    const { send } = createWorld();

    const response = await send("POST", "/translations/lookup", {
      body: { items: itemsFor([id]), locale: "en" },
    });

    expect(response.status).toBe(200);
    const body = (await response.json()) as AutoTranslateResponse;
    expect(fieldsOf(body, id)).toEqual(
      ["summary", "body"].map(name => ({
        fingerprint: null,
        name,
        reason: "not_found",
        state: "unavailable",
      })),
    );
  });

  it("answers an unknown content type the same way", async () => {
    const { send } = createWorld();

    const response = await send("POST", "/translations/lookup", {
      body: {
        items: [{ contentTypeId: "test.nope", fields: [{ name: "x" }], id: 1 }],
        locale: "en",
      },
    });

    expect(((await response.json()) as AutoTranslateResponse).items).toEqual([
      {
        contentTypeId: "test.nope",
        fields: [
          {
            fingerprint: null,
            name: "x",
            reason: "not_found",
            state: "unavailable",
          },
        ],
        id: "1",
      },
    ]);
  });

  it("serves the saved translation of a public record without queuing or storing anything", async () => {
    const { memory, send } = createWorld();

    const response = await send("POST", "/translations/lookup", {
      body: { items: itemsFor([NOTE.PUBLISHED]), locale: "en" },
    });

    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const body = (await response.json()) as AutoTranslateResponse;
    expect(fieldsOf(body, NOTE.PUBLISHED)).toEqual([
      {
        fingerprint: fingerprintOf("summary"),
        name: "summary",
        sourceLocale: "pl",
        state: "ready",
        value: doc("Login problem"),
      },
      { fingerprint: fingerprintOf("body"), name: "body", state: "missing" },
    ]);
    expect(memory.rows(core_content_ai_translation_jobs)).toEqual([]);
    expect(memory.rows(core_content_language_detections)).toEqual([]);
  });

  it.each([
    [LANGUAGE_DETECTOR_VERSION, "original"],
    [LANGUAGE_DETECTOR_VERSION - 1, "missing"],
  ])(
    "uses detections from version %i only when current",
    async (detectorVersion, state) => {
      const { memory, send } = createWorld();
      const stored = [SUMMARY, BODY].map(value => ({
        createdAt: LIVE,
        confident: true,
        detectorVersion,
        locale: "en",
        textFingerprint: sha256Hex(autoTranslateSource(value).plain),
      }));
      await memory.db.insert(core_content_language_detections).values(stored);

      const response = await send("POST", "/translations/lookup", {
        body: { items: itemsFor([NOTE.PUBLISHED]), locale: "en" },
      });

      const body = (await response.json()) as AutoTranslateResponse;
      expect(fieldsOf(body, NOTE.PUBLISHED)).toContainEqual(
        expect.objectContaining({ name: "body", state }),
      );
      expect(memory.rows(core_content_language_detections)).toEqual(stored);
    },
  );

  it("answers stale for a page that renders an older version", async () => {
    const { send } = createWorld();

    const response = await send("POST", "/translations/lookup", {
      body: {
        items: [
          {
            contentTypeId: noteType.id,
            fields: [{ fingerprint: "f".repeat(64), name: "summary" }],
            id: NOTE.PUBLISHED,
          },
        ],
        locale: "en",
      },
    });

    expect(
      fieldsOf(
        (await response.json()) as AutoTranslateResponse,
        NOTE.PUBLISHED,
      ),
    ).toEqual([
      {
        fingerprint: fingerprintOf("summary"),
        name: "summary",
        state: "stale",
      },
    ]);
  });

  it("answers disabled for everything while the site has it off", async () => {
    const { send } = createWorld({ enabled: false });

    const response = await send("POST", "/translations/lookup", {
      body: { items: itemsFor([NOTE.PUBLISHED]), locale: "en" },
    });

    expect(
      fieldsOf(
        (await response.json()) as AutoTranslateResponse,
        NOTE.PUBLISHED,
      ),
    ).toEqual(
      ["summary", "body"].map(name => ({
        fingerprint: null,
        name,
        reason: "disabled",
        state: "unavailable",
      })),
    );
  });
});

describe("POST /translations/request", () => {
  it.each(["malformed segments", "provider overload"])(
    "retries %s once under a new reservation and serves the saved answer on the next click",
    async failure => {
      const { memory, send, runAsSystem, sendToUser } = createWorld();
      const spend = vi
        .spyOn(budget, "contentTranslationSpendUsd")
        .mockResolvedValue({
          periodStart: LIVE,
          periodEnd: new Date("2999-01-01"),
          spentUsd: "0",
        });
      try {
        const result = (id: string) => ({
          output: { segments: [{ id, text: "I can’t sign in." }] },
          usage: { modelId: "translator" },
          runId: 1,
        });
        if (failure === "provider overload") {
          vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
          runAsSystem.mockRejectedValueOnce(
            new AiError("AI_PROVIDER_FAILED", "Busy", { providerBusy: true }),
          );
        } else {
          runAsSystem.mockResolvedValueOnce(result("s2"));
        }
        runAsSystem.mockResolvedValueOnce(result("s1"));
        const translate = async () => {
          const res = await send("POST", "/translations/request", {
            user: MEMBER,
            body: {
              items: itemsFor([NOTE.PUBLISHED]),
              locale: "en",
              mode: "manual",
            },
          });
          expect(res.status).toBe(200);
          return fieldsOf(
            (await res.json()) as AutoTranslateResponse,
            NOTE.PUBLISHED,
          );
        };
        const request = translate();
        if (failure === "provider overload") {
          await vi.waitFor(() => expect(runAsSystem).toHaveBeenCalledTimes(1));
          await vi.advanceTimersByTimeAsync(1000);
        }
        const fields = await request;
        expect(fields?.[1]).toMatchObject({
          state: "ready",
          value: doc("I can’t sign in."),
        });
        expect(await translate()).toEqual(fields);
        expect(runAsSystem.mock.calls.map(([r]) => r.input.repair)).toEqual([
          false,
          failure === "malformed segments",
        ]);
        expect(
          new Set(runAsSystem.mock.calls.map(([r]) => r.idempotencyKey)).size,
        ).toBe(2);
        expect(sendToUser).toHaveBeenCalledWith(MEMBER, expect.anything(), {
          locale: "en",
        });
        expect(memory.rows(core_queue)).toMatchObject([
          { status: "completed" },
        ]);
      } finally {
        vi.useRealTimers();
        spend.mockRestore();
      }
    },
  );
  it("asks a guest to sign in instead of queuing, and still serves saved translations", async () => {
    const { memory, send } = createWorld();

    const response = await send("POST", "/translations/request", {
      body: {
        items: itemsFor([NOTE.PUBLISHED, NOTE.DRAFT]),
        locale: "en",
        mode: "manual",
      },
    });

    expect(response.status).toBe(200);
    const body = (await response.json()) as AutoTranslateResponse;
    expect(fieldsOf(body, NOTE.PUBLISHED)).toEqual([
      expect.objectContaining({ name: "summary", state: "ready" }),
      {
        fingerprint: fingerprintOf("body"),
        name: "body",
        reason: "sign_in",
        state: "unavailable",
      },
    ]);
    expect(fieldsOf(body, NOTE.DRAFT)).toEqual(
      ["summary", "body"].map(name => ({
        fingerprint: null,
        name,
        reason: "not_found",
        state: "unavailable",
      })),
    );
    expect(memory.rows(core_content_ai_translation_jobs)).toEqual([]);
  });
});

describe("the reader's preference", () => {
  it("keeps a guest's choice in a cookie the page can read", async () => {
    const { send } = createWorld();

    const response = await send("PUT", "/translations/preference", {
      body: { auto: false },
    });

    expect(response.status).toBe(200);
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`${AUTO_TRANSLATE_COOKIE}=0`);
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).not.toContain("HttpOnly");

    const settings = await send("GET", "/translations/settings", {
      cookie: `${AUTO_TRANSLATE_COOKIE}=0`,
    });
    expect(await settings.json()).toEqual({
      auto: false,
      canGenerate: false,
      enabled: true,
      locales: ["en", "pl"],
    });
  });

  it("keeps a member's choice on the account, not in a cookie", async () => {
    const { memory, send } = createWorld();

    const response = await send("PUT", "/translations/preference", {
      body: { auto: false },
      user: MEMBER,
    });

    expect(response.headers.get("set-cookie")).toBeNull();
    expect(memory.rows(core_users)[0]?.autoTranslateContent).toBe(false);

    const settings = await send("GET", "/translations/settings", {
      cookie: `${AUTO_TRANSLATE_COOKIE}=1`,
      user: MEMBER,
    });
    expect(await settings.json()).toMatchObject({
      auto: false,
      canGenerate: true,
    });
  });
});
