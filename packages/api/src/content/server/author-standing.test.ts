import type { Table } from "drizzle-orm";
import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SanctionType } from "@/lib/moderation/warnings";

import { core_audit_logs } from "@/database/audit";
import {
  core_content_revisions,
  core_content_schedules,
} from "@/database/content";
import { core_content_containers } from "@/database/content-containers";
import { core_content_submissions } from "@/database/content-submissions";
import { core_languages } from "@/database/languages";
import { core_queue } from "@/database/queue";
import { core_users, core_users_secondary_roles } from "@/database/users";
import {
  core_moderation_role_sanctions,
  core_moderation_sanctions,
} from "@/database/warnings";
import { QueueModel } from "@/models/queue";
import { contentScheduleQueueTask } from "@/modules/content/tasks/content-schedule.task";
import { createTestCache } from "@/tests/cache";
import { testPolicyBoardContainers } from "@/tests/content-fixtures";
import {
  POLICY_PLUGIN_ID,
  policyBoardRows,
  policyTopicRow,
  policyTopics,
} from "@/tests/content-policies";
import { probeDb } from "@/tests/db-probe";
import { createMemoryDb } from "@/tests/memory-db";
import {
  grantStaffPermissions,
  ROOT_STAFF_PERMISSIONS,
} from "@/tests/staff-permissions";

import { defineContentType } from "../define";
import { field } from "../fields";
import {
  contentAdminAuthorGuard,
  writeContentAsAdmin,
} from "./author-standing";
import { createContentModel } from "./model";
import { buildContentRoutes } from "./routes";

const ADMIN = 1;
const RECORD = { DRAFT: 2, OTHERS: 3, PUBLISHED: 1, UNKNOWN: 9 } as const;

/** What the guard answers for each action, in front of a route that says `204`. */
const answers = async (type: null | SanctionType) => {
  const { db } = createMemoryDb([
    [core_users, [{ id: ADMIN, roleId: 2 }]],
    [
      core_moderation_sanctions,
      type
        ? [
            {
              endsAt: null,
              id: 1,
              revokedAt: null,
              startsAt: new Date(0),
              type,
              userId: ADMIN,
            },
          ]
        : [],
    ],
    [
      policyTopics.table,
      [
        policyTopicRow(RECORD.PUBLISHED, 1, { author: ADMIN }),
        policyTopicRow(RECORD.DRAFT, 1, { author: ADMIN, status: "draft" }),
        policyTopicRow(RECORD.OTHERS, 1, { author: 7 }),
      ],
    ],
  ]);
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("admin", {
      user: { id: ADMIN },
    } as unknown as Context["var"]["admin"]);
    c.set("cache", createTestCache());
    c.set("db", db as unknown as Context["var"]["db"]);
    await next();
  });
  app.post("/", contentAdminAuthorGuard(policyTopics, "create"), c =>
    c.body(null, 204),
  );
  for (const action of ["edit", "publish"] as const) {
    app.post(
      `/:id/${action}`,
      contentAdminAuthorGuard(policyTopics, action),
      c => c.body(null, 204),
    );
  }
  app.onError(error => {
    if (error instanceof HTTPException) return error.getResponse();
    throw error;
  });
  const ask = async (path: string) => {
    const response = await app.request(path, { method: "POST" });
    if (response.status === 204) return "ok";
    const { issues } = (await response.json()) as {
      issues: { code: string }[];
    };

    return `${response.status} ${issues[0]?.code}`;
  };
  const onRecords = async (action: "edit" | "publish") =>
    await Promise.all(
      Object.values(RECORD)
        .sort((a, b) => a - b)
        .map(async id => await ask(`/${id}/${action}`)),
    );

  return {
    create: await ask("/"),
    edit: await onRecords("edit"),
    publish: await onRecords("publish"),
  };
};

const RESTRICTED = "403 posting_restricted";
const APPROVAL = "403 approval_required";

// Per record: their own published one, their own draft, someone else's, none.
it.each<[null | SanctionType, Awaited<ReturnType<typeof answers>>]>([
  [
    null,
    {
      create: "ok",
      edit: ["ok", "ok", "ok", "ok"],
      publish: ["ok", "ok", "ok", "ok"],
    },
  ],
  [
    "posting_restriction",
    {
      create: RESTRICTED,
      edit: [RESTRICTED, RESTRICTED, "ok", "ok"],
      publish: [RESTRICTED, RESTRICTED, "ok", "ok"],
    },
  ],
  [
    "content_approval",
    {
      create: "ok",
      edit: [APPROVAL, "ok", "ok", "ok"],
      publish: [APPROVAL, APPROVAL, "ok", "ok"],
    },
  ],
])("in the AdminCP, staff with %s", async (type, expected) => {
  expect(await answers(type)).toEqual(expected);
});

const NOW = new Date("2026-12-01T12:00:00.000Z");
const AUTHOR_ROLE = 2;
const COLLEAGUE = 7;

const sharedTopic = {
  publication: true,
  visibility: true,
  duplication: true,
  move: { field: "board" },
  fields: {
    title: field.text({ required: true, minLength: 3, maxLength: 200 }),
    slug: field.slug({ source: "title" }),
    author: field.user(),
    board: field.container({
      definition: testPolicyBoardContainers,
      required: true,
    }),
  },
} as const;

const publicWrite = {
  ownership: { field: "author" },
  create: { fields: ["title", "board"] },
  update: { fields: ["title"] },
} as const;

/** Every write an AdminCP can make on a record that is not localized. */
const topics = createContentModel(
  defineContentType({
    ...sharedTopic,
    id: "test.sanctioned-topic",
    tableName: "test_sanctioned_topics",
    editorial: { scheduling: true },
    publicApi: { path: "sanctioned-topics", fields: ["id", "title", "slug"] },
    publicWrite,
  }),
);

/** The same writes without versions and revisions, through the other service. */
const notes = createContentModel(
  defineContentType({
    ...sharedTopic,
    id: "test.sanctioned-note",
    tableName: "test_sanctioned_notes",
    publicApi: { path: "sanctioned-notes", fields: ["id", "title", "slug"] },
    publicWrite,
  }),
);

const sharedPage = {
  localization: { defaultLocale: "en", fallback: "default" },
  publication: true,
  fields: {
    title: field.text({ localized: true, required: true, maxLength: 200 }),
    slug: field.slug({ localized: true, source: "title" }),
    featured: field.boolean({ defaultValue: false }),
    author: field.user(),
  },
} as const;
const pageSearch = {
  authorField: "author",
  contentFields: ["title"],
  titleField: "title",
} as const;

/** Localized: `publicWrite` is not available there, search names the author. */
const pages = createContentModel(
  defineContentType({
    ...sharedPage,
    id: "test.sanctioned-page",
    tableName: "test_sanctioned_pages",
    editorial: true,
    publicApi: { path: "sanctioned-pages", fields: ["id", "title", "slug"] },
    search: { ...pageSearch, pathTemplate: "/{locale}/sanctioned/{slug}" },
  }),
);
const plainPages = createContentModel(
  defineContentType({
    ...sharedPage,
    id: "test.sanctioned-plain-page",
    tableName: "test_sanctioned_plain_pages",
    publicApi: { path: "plain-pages", fields: ["id", "title", "slug"] },
    search: { ...pageSearch, pathTemplate: "/{locale}/plain/{slug}" },
  }),
);

const MODELS = { notes, pages, plainPages, topics };
type Kind = keyof typeof MODELS;

const EN = 1;
const OWN = { DRAFT: 11, HIDDEN: 13, PUBLISHED: 12 } as const;
const THEIRS = { DRAFT: 21, HIDDEN: 23, PUBLISHED: 22 } as const;
const REVISION = 500;

const rowsFor = (kind: Kind, author: number, ids: Record<string, number>) => {
  const localized = kind === "pages" || kind === "plainPages";

  return Object.entries(ids).map(([state, id]) => ({
    author,
    createdAt: new Date(0),
    id,
    publishedAt: state === "DRAFT" ? null : new Date(0),
    status: state === "DRAFT" ? "draft" : "published",
    updatedAt: new Date(0),
    ...(kind === "topics" || kind === "pages" ? { version: 1 } : {}),
    ...(localized
      ? { featured: false }
      : {
          board: 1,
          hiddenAt: state === "HIDDEN" ? new Date(0) : null,
          hiddenBy: null,
          slug: `record-${id}`,
          title: `Record ${id}`,
        }),
  }));
};

const translationsFor = (ids: number[]) =>
  ids.map(id => ({
    createdAt: new Date(0),
    itemId: id,
    languageId: EN,
    publishedAt: null,
    slug: `record-${id}`,
    status: "draft",
    title: `Record ${id}`,
    updatedAt: new Date(0),
    version: 1,
  }));

const adminWorld = async (kind: Kind) => {
  const model = MODELS[kind];
  const all = [...Object.values(OWN), ...Object.values(THEIRS)];
  const tables: [Table, readonly object[]][] = [
    [
      core_users,
      [ADMIN, COLLEAGUE].map(id => ({
        email: `${id}@example.com`,
        id,
        name: `user-${id}`,
        nameCode: `user-${id}`,
        roleId: AUTHOR_ROLE,
      })),
    ],
    [core_users_secondary_roles, []],
    [core_moderation_sanctions, []],
    [core_moderation_role_sanctions, []],
    [core_content_containers, policyBoardRows()],
    [
      core_languages,
      [
        { code: "en", default: true, id: EN, name: "English" },
        { code: "pl", default: false, id: 2, name: "Polski" },
      ],
    ],
    [
      model.table,
      [...rowsFor(kind, ADMIN, OWN), ...rowsFor(kind, COLLEAGUE, THEIRS)],
    ],
    ...(model.translationTable
      ? ([[model.translationTable, translationsFor(all)]] as [
          Table,
          readonly object[],
        ][])
      : []),
    [
      core_content_revisions,
      all.flatMap(id => {
        const revision = {
          contentTypeId: model.definition.id,
          createdAt: new Date(0),
          itemId: String(id),
          pluginId: POLICY_PLUGIN_ID,
          version: 0,
        };

        return [
          {
            ...revision,
            id: REVISION + id,
            languageId: null,
            snapshot: { fields: { title: "An older title" }, schemaVersion: 1 },
          },
        ];
      }),
    ],
    [core_content_schedules, []],
    [core_content_submissions, []],
    [core_queue, []],
    [core_audit_logs, []],
  ];
  const memory = createMemoryDb(tables);
  const probe = probeDb(memory.db);
  const cache = createTestCache();
  await grantStaffPermissions(cache, {
    permissions: ROOT_STAFF_PERMISSIONS,
    userId: ADMIN,
  });
  const emitted: { inTransaction: boolean; name: string }[] = [];

  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("admin", {
      user: { id: ADMIN, roleId: AUTHOR_ROLE },
    } as unknown as Context["var"]["admin"]);
    c.set("cache", cache);
    c.set("core", {
      contentModels: [{ model, pluginId: POLICY_PLUGIN_ID }],
      queue: [{ ...contentScheduleQueueTask, module: "content" }],
    } as unknown as Context["var"]["core"]);
    c.set("db", probe.db as unknown as Context["var"]["db"]);
    c.set("events", {
      emit: async ({ name }: { name: string }) => {
        emitted.push({ inTransaction: probe.inTransaction(), name });

        return await Promise.resolve({ delivered: 0, failures: [] });
      },
    } as unknown as Context["var"]["events"]);
    // Names a copy, for which it only has the English fallback here.
    c.set("i18n", {
      getTranslator: async () => await Promise.resolve({ has: () => false }),
      resolveSupportedLocale: () => "en",
    } as unknown as Context["var"]["i18n"]);
    c.set("queue", new QueueModel(c as Context));
    await next();
  });
  for (const { handler, route } of buildContentRoutes(model as never, {
    pluginId: POLICY_PLUGIN_ID,
  })) {
    app.openapi(route, handler);
  }
  app.onError((error, c) =>
    error instanceof HTTPException
      ? error.getResponse()
      : c.json({ error: String(error) }, 500),
  );

  return {
    emitted,
    lift: async () => {
      await memory.db
        .update(core_moderation_sanctions)
        .set({ revokedAt: new Date() });
    },
    memory,
    probe,
    /** Another admin applies a sanction, in a transaction of its own. */
    sanction: async (type: SanctionType, from: "account" | "role") => {
      const row = { endsAt: null, startsAt: NOW, type };
      if (from === "role") {
        await memory.db
          .insert(core_moderation_role_sanctions)
          .values({ ...row, roleId: AUTHOR_ROLE });
      } else {
        await memory.db
          .insert(core_moderation_sanctions)
          .values({ ...row, source: "manual", userId: ADMIN });
      }
    },
    send: async ([method, path, body]: Call) =>
      await app.request(path, {
        method,
        ...(body === undefined
          ? {}
          : {
              body: JSON.stringify(body),
              headers: { "content-type": "application/json" },
            }),
      }),
    /** Every table a write could have left something in. */
    state: () =>
      tables.map(([table]) => table).map(table => memory.rows(table)),
    /** A record of the admin that a sanction sent to review. */
    submit: async (id: number) => {
      await memory.db.insert(core_content_submissions).values({
        authorId: ADMIN,
        contentTypeId: model.definition.id,
        itemId: String(id),
        kind: "create",
        pluginId: POLICY_PLUGIN_ID,
        requirement: "author_sanction",
      });
    },
  };
};

type Call = [method: string, path: string, body?: unknown];

const answerOf = async (response: Response) => {
  if (response.status !== 403) return String(response.status);
  const { issues } = (await response.json()) as { issues: { code: string }[] };

  return `403 ${issues[0]?.code}`;
};

const publishAt = {
  action: "publish",
  scheduledFor: "2026-12-02T12:00:00.000Z",
};

type Records = Record<"DRAFT" | "HIDDEN" | "PUBLISHED", number>;

/** Each write of the AdminCP, on the admin's records or on somebody else's. */
const WRITES: [
  name: string,
  kind: Kind,
  (records: Records) => Call,
  answers: { content_approval: number | string; status: number },
][] = [
  [
    "saving a published record",
    "topics",
    ({ PUBLISHED }) => [
      "PUT",
      `/${PUBLISHED}`,
      { expectedVersion: 1, values: { title: "Changed" } },
    ],
    { content_approval: APPROVAL, status: 200 },
  ],
  [
    "saving a draft",
    "topics",
    ({ DRAFT }) => [
      "PUT",
      `/${DRAFT}`,
      { expectedVersion: 1, values: { title: "Changed" } },
    ],
    { content_approval: 200, status: 200 },
  ],
  [
    "restoring a revision",
    "topics",
    ({ PUBLISHED }) => [
      "POST",
      `/${PUBLISHED}/revisions/${REVISION + PUBLISHED}/restore`,
      { expectedVersion: 1 },
    ],
    { content_approval: APPROVAL, status: 200 },
  ],
  [
    "publishing",
    "topics",
    ({ DRAFT }) => ["POST", `/${DRAFT}/publish`],
    { content_approval: APPROVAL, status: 200 },
  ],
  [
    "scheduling",
    "topics",
    ({ DRAFT }) => ["POST", `/${DRAFT}/schedule`, publishAt],
    { content_approval: APPROVAL, status: 200 },
  ],
  [
    "showing again",
    "topics",
    ({ HIDDEN }) => ["POST", `/${HIDDEN}/unhide`],
    { content_approval: APPROVAL, status: 200 },
  ],
  [
    "moving",
    "topics",
    ({ PUBLISHED }) => ["POST", `/${PUBLISHED}/move`, { to: 2 }],
    { content_approval: APPROVAL, status: 200 },
  ],
  [
    "saving without revisions",
    "notes",
    ({ PUBLISHED }) => ["PUT", `/${PUBLISHED}`, { title: "Changed" }],
    { content_approval: APPROVAL, status: 200 },
  ],
  [
    "publishing without revisions",
    "notes",
    ({ DRAFT }) => ["POST", `/${DRAFT}/publish`],
    { content_approval: APPROVAL, status: 200 },
  ],
  [
    "showing again without revisions",
    "notes",
    ({ HIDDEN }) => ["POST", `/${HIDDEN}/unhide`],
    { content_approval: APPROVAL, status: 200 },
  ],
  [
    "moving without revisions",
    "notes",
    ({ PUBLISHED }) => ["POST", `/${PUBLISHED}/move`, { to: 2 }],
    { content_approval: APPROVAL, status: 200 },
  ],
  ...(["pages", "plainPages"] as const).flatMap((kind): typeof WRITES => [
    [
      `saving every language (${kind})`,
      kind,
      ({ PUBLISHED }) => [
        "PUT",
        `/${PUBLISHED}/localized`,
        {
          ...(kind === "pages" ? { expectedVersion: 1 } : {}),
          translations: [
            { expectedVersion: 1, locale: "en", values: { title: "Changed" } },
          ],
          values: { featured: true },
        },
      ],
      { content_approval: APPROVAL, status: 200 },
    ],
    [
      `adding a language (${kind})`,
      kind,
      ({ PUBLISHED }) => [
        "POST",
        `/${PUBLISHED}/translations/pl`,
        { values: { title: "Nowy" } },
      ],
      { content_approval: APPROVAL, status: 201 },
    ],
    [
      `saving a language (${kind})`,
      kind,
      ({ PUBLISHED }) => [
        "PUT",
        `/${PUBLISHED}/translations/en`,
        { expectedVersion: 1, values: { title: "Changed" } },
      ],
      { content_approval: APPROVAL, status: 200 },
    ],
    [
      `publishing a language (${kind})`,
      kind,
      ({ DRAFT }) => [
        "POST",
        `/${DRAFT}/translations/en/publish`,
        { expectedVersion: 1 },
      ],
      { content_approval: APPROVAL, status: 200 },
    ],
  ]),
];

const CREATES: [name: string, kind: Kind, Call][] = [
  [
    "a record",
    "topics",
    ["POST", "/", { author: ADMIN, board: 1, title: "A new one" }],
  ],
  [
    "a record without revisions",
    "notes",
    ["POST", "/", { author: ADMIN, board: 1, title: "A new one" }],
  ],
  [
    "a copy of a colleague's record",
    "topics",
    ["POST", `/${THEIRS.PUBLISHED}/duplicate`, {}],
  ],
  [
    "a copy without revisions",
    "notes",
    ["POST", `/${THEIRS.PUBLISHED}/duplicate`, {}],
  ],
  ...(["pages", "plainPages"] as const).map(
    (kind): (typeof CREATES)[number] => [
      `a localized record (${kind})`,
      kind,
      [
        "POST",
        "/localized",
        {
          translations: [{ locale: "en", values: { title: "A new one" } }],
          values: { author: ADMIN },
        },
      ],
    ],
  ),
];

/**
 * A sanction that starts, or a submission that opens, after the guard of the
 * route let the request through. See `probeDb` for what this shows about locks.
 */
describe("a write of the AdminCP that a sanction overtakes", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** Sends `call` and runs `meanwhile` just before its transaction begins. */
  const race = async (
    h: Awaited<ReturnType<typeof adminWorld>>,
    call: Call,
    meanwhile: () => Promise<void>,
  ) => {
    const gate = h.probe.hold();
    const response = h.send(call);
    const early = await Promise.race([
      gate.reached.then(() => null),
      response.then(async answer => await answer.clone().text()),
    ]);
    expect(early).toBeNull();
    await meanwhile();
    const before = h.state();
    gate.release();

    return { before, response: await response };
  };

  it.each(WRITES)("%s", async (_, kind, callOn, answers) => {
    const outcomes = {
      posting_restriction: RESTRICTED,
      content_approval: String(answers.content_approval),
      suspension: RESTRICTED,
    };
    for (const [type, expected] of Object.entries(outcomes)) {
      const h = await adminWorld(kind);
      const { before, response } = await race(h, callOn(OWN), async () => {
        await h.sanction(
          type as SanctionType,
          type === "suspension" ? "role" : "account",
        );
      });

      expect([type, await answerOf(response)]).toEqual([type, expected]);
      if (expected.startsWith("403")) {
        expect(h.state()).toEqual(before);
        expect(h.emitted).toEqual([]);
      }

      // What a colleague wrote is theirs to moderate.
      const others = await adminWorld(kind);
      const moderated = await race(others, callOn(THEIRS), async () => {
        await others.sanction(type as SanctionType, "account");
      });
      expect(moderated.response.status).toBe(answers.status);
      expect(others.state()).not.toEqual(moderated.before);
    }
  });

  it.each(WRITES)(
    "%s stands when it commits first, and the next one is refused",
    async (_, kind, callOn, { status }) => {
      const h = await adminWorld(kind);
      const before = h.state();

      expect((await h.send(callOn(OWN))).status).toBe(status);
      // The decision and the whole write share one transaction.
      expect(h.probe.counts.transactions).toBe(1);
      const written = h.state();
      await h.sanction("posting_restriction", "account");

      expect(written).not.toEqual(before);
      expect(await answerOf(await h.send(callOn(OWN)))).toBe(RESTRICTED);
      expect(h.emitted.length).toBeGreaterThan(0);
      expect(h.emitted.filter(event => event.inTransaction)).toEqual([]);
    },
  );

  it.each(CREATES)("creating %s", async (_, kind, call) => {
    for (const [type, expected] of [
      ["posting_restriction", RESTRICTED],
      ["content_approval", "201"],
    ] as const) {
      const h = await adminWorld(kind);
      const { before, response } = await race(h, call, async () => {
        await h.sanction(type, "account");
      });

      expect([type, await answerOf(response)]).toEqual([type, expected]);
      if (type === "posting_restriction") {
        expect(h.state()).toEqual(before);
        expect(h.emitted).toEqual([]);
      } else {
        // The new one is a private draft.
        const created = h.memory
          .rows(MODELS[kind].table)
          .filter(({ id }) => Number(id) > THEIRS.HIDDEN);
        expect(created.map(({ status }) => status)).toEqual(["draft"]);
      }
    }
  });

  it.each([
    ["now", (id: number): Call => ["POST", `/${id}/publish`]],
    ["later", (id: number): Call => ["POST", `/${id}/schedule`, publishAt]],
  ])(
    "does not let its author publish %s what a lifted sanction sent to review",
    async (_, callOn) => {
      const h = await adminWorld("topics");
      const { before, response } = await race(
        h,
        callOn(OWN.DRAFT),
        async () => {
          await h.sanction("content_approval", "account");
          await h.submit(OWN.DRAFT);
          await h.lift();
        },
      );

      expect(await answerOf(response)).toBe(APPROVAL);
      expect(h.state()).toEqual(before);
      expect(h.emitted).toEqual([]);
    },
  );

  it.each([
    ["hiding", (id: number): Call => ["POST", `/${id}/hide`]],
    ["unpublishing", (id: number): Call => ["POST", `/${id}/unpublish`]],
    [
      "deleting",
      (id: number): Call => ["DELETE", `/${id}`, { expectedVersion: 1 }],
    ],
  ])("leaves %s one's own record possible", async (_, callOn) => {
    const h = await adminWorld("topics");
    await h.sanction("posting_restriction", "account");

    expect((await h.send(callOn(OWN.PUBLISHED))).status).toBe(200);
  });

  it("does not let a restricted admin take over a colleague's record", async () => {
    const h = await adminWorld("topics");
    await h.sanction("content_approval", "account");
    const before = h.state();

    const response = await h.send([
      "PUT",
      `/${THEIRS.PUBLISHED}`,
      { expectedVersion: 1, values: { author: ADMIN, title: "Mine now" } },
    ]);

    expect(await answerOf(response)).toBe(APPROVAL);
    expect(h.state()).toEqual(before);
    expect(h.emitted).toEqual([]);
  });

  it("locks the member, their roles, the schedules and then the record", async () => {
    const h = await adminWorld("topics");

    await h.send(["POST", `/${OWN.DRAFT}/schedule`, publishAt]);

    expect(h.probe.locks).toEqual([
      ["core_users", "key share"],
      ["core_roles", "key share"],
      ["core_content_schedules", "update"],
      ["test_sanctioned_topics", "update"],
    ]);
  });

  it("asks nothing of the system, which is no admin", async () => {
    const h = await adminWorld("topics");
    await h.sanction("posting_restriction", "account");
    const c = {
      get: (key: string) => (key === "db" ? h.probe.db : undefined),
    } as unknown as Context;

    await writeContentAsAdmin(
      c,
      topics,
      { action: "publish", id: OWN.DRAFT },
      async tx =>
        await tx
          .update(topics.table)
          .set({ title: "By the system" })
          .where(eq(topics.columns.id, OWN.DRAFT)),
    );

    expect(
      h.memory.rows(topics.table).find(({ id }) => id === OWN.DRAFT)?.title,
    ).toBe("By the system");
  });
});
