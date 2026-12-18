import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import { describe, expect, it, vi } from "vitest";

import type { LegalTranslation } from "@/lib/legal";
import type { PermissionsStaffArgs } from "@/lib/permission-staff";

import { core_audit_logs } from "@/database/audit";
import {
  core_legal_documents,
  core_legal_drafts,
  core_legal_email_campaigns,
  core_legal_email_deliveries,
  core_legal_versions,
} from "@/database/legal";
import { core_users } from "@/database/users";
import { legalVersionAnnouncedEvent } from "@/events/legal";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import {
  announceLegalAdminRoute,
  listLegalAcceptancesAdminRoute,
  listLegalDeliveriesAdminRoute,
  previewLegalEmailAdminRoute,
  retryLegalDeliveriesAdminRoute,
  saveLegalDraftAdminRoute,
  showLegalDraftAdminRoute,
  showLegalOverviewAdminRoute,
  showLegalVersionAdminRoute,
} from "./legal.routes";

const legal = (permission: string): PermissionsStaffArgs => ({
  module: "legal",
  permission,
  plugin: "@vitnode/core",
});

/** Each admin holds exactly the dependencies of the permission they are named after. */
const ADMINS = {
  editor: [legal("can_view"), legal("can_edit")],
  nobody: [
    { module: "users", permission: "can_view", plugin: "@vitnode/core" },
  ],
  publisher: [legal("can_view"), legal("can_edit"), legal("can_publish")],
  records: [legal("can_view"), legal("can_view_records")],
  retrier: [
    legal("can_view"),
    legal("can_view_records"),
    legal("can_retry_deliveries"),
  ],
  viewer: [legal("can_view")],
} satisfies Record<string, PermissionsStaffArgs[]>;

type Admin = keyof typeof ADMINS;

const ADMIN_IDS = Object.fromEntries(
  Object.keys(ADMINS).map((name, index) => [name, index + 1]),
) as Record<Admin, number>;

/** A member who joined after the admins: the campaign boundary. */
const MEMBER = {
  email: "member@example.com",
  id: 40,
  name: "member",
  nameCode: "member",
};

const PAST = new Date("2026-01-01T00:00:00.000Z");
const REQUEST_KEY = "8f9a3f0e-8e4d-4f86-9c1e-2b9f4b5f1a01";

const translation = (
  languageCode: string,
  overrides: Partial<LegalTranslation> = {},
): LegalTranslation => ({
  acceptanceLabel: "I accept the Terms",
  body: {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "Secret body text" }],
      },
    ],
  },
  languageCode,
  summary: "What changed",
  title: "Terms of Service",
  ...overrides,
});

const versionRow = (overrides: Record<string, unknown> = {}) => ({
  action: "require",
  announcedAt: PAST,
  defaultLanguageCode: "en",
  draftRevision: 1,
  effectiveAt: PAST,
  id: 1,
  kind: "terms",
  publishedById: null,
  requestKey: "0d7c1f3a-1111-4a1a-9a1a-111111111111",
  translations: [translation("en")],
  version: 1,
  ...overrides,
});

interface HarnessOptions {
  deliveries?: Record<string, unknown>[];
  draft?: null | Record<string, unknown>;
  failDispatch?: boolean;
  versions?: Record<string, unknown>[];
  withEmail?: boolean;
}

const harness = async ({
  deliveries = [],
  draft = {
    announcedVersion: null,
    kind: "terms",
    revision: 3,
    termsAction: "inform",
    translations: [translation("en")],
    updatedAt: PAST,
  },
  failDispatch = false,
  versions = [versionRow()],
  withEmail = true,
}: HarnessOptions = {}) => {
  const cache = createTestCache();
  for (const [name, permissions] of Object.entries(ADMINS)) {
    await grantStaffPermissions(cache, {
      permissions,
      userId: ADMIN_IDS[name as Admin],
    });
  }
  const lastVersion = Math.max(
    0,
    ...versions
      .filter(row => row.kind !== "privacy")
      .map(row => Number(row.version)),
  );
  const memory = createMemoryDb([
    [
      core_users,
      [
        ...Object.entries(ADMIN_IDS).map(([name, id]) => ({
          email: `${name}@example.com`,
          id,
          name,
          nameCode: name,
        })),
        MEMBER,
      ],
    ],
    [
      core_legal_documents,
      [
        { kind: "terms", lastVersion, updatedAt: PAST },
        { kind: "privacy", lastVersion: 0, updatedAt: PAST },
      ],
    ],
    [core_legal_drafts, draft ? [draft] : []],
    [core_legal_versions, versions],
    [
      core_legal_email_campaigns,
      versions.map(row => ({
        boundaryUserId: MEMBER.id,
        createdAt: PAST,
        cursorUserId: MEMBER.id,
        status: "done",
        versionId: row.id,
      })),
    ],
    [core_legal_email_deliveries, deliveries],
    [core_audit_logs, []],
  ]);
  const dispatch = vi.fn(async () => {
    if (failDispatch) throw new Error("queue unavailable");

    return Promise.resolve();
  });
  const emit = vi.fn(async () => Promise.resolve(undefined));
  const build = vi.fn(async () =>
    Promise.resolve({ html: "<p>email</p>", subject: "Terms updated" }),
  );

  const app = new OpenAPIHono();
  // Unexpected errors answer 500 without the default console trace.
  app.onError((error, c) =>
    error instanceof HTTPException
      ? error.getResponse()
      : c.json({ error: "internal" }, 500),
  );
  app.use("*", async (c, next) => {
    const name = c.req.header("x-admin") as Admin;
    c.set("admin", {
      user: { id: ADMIN_IDS[name], name },
    } as unknown as Context["var"]["admin"]);
    c.set("cache", cache);
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("core", {
      email: withEmail ? { adapter: { sendEmail: vi.fn() } } : undefined,
    } as unknown as Context["var"]["core"]);
    c.set("i18n", {
      defaultLocale: "en",
      resolveLocale: () => "en",
    } as unknown as Context["var"]["i18n"]);
    c.set("email", { build } as unknown as Context["var"]["email"]);
    c.set("events", { emit } as unknown as Context["var"]["events"]);
    c.set("queue", { dispatch } as unknown as Context["var"]["queue"]);
    c.set("log", { warn: vi.fn() } as unknown as Context["var"]["log"]);
    await next();
  });
  for (const built of [
    showLegalOverviewAdminRoute,
    showLegalDraftAdminRoute,
    saveLegalDraftAdminRoute,
    previewLegalEmailAdminRoute,
    announceLegalAdminRoute,
    showLegalVersionAdminRoute,
    listLegalDeliveriesAdminRoute,
    retryLegalDeliveriesAdminRoute,
    listLegalAcceptancesAdminRoute,
  ]) {
    app.openapi(built.route, built.handler);
  }

  const request = async (
    admin: Admin,
    method: string,
    path: string,
    body?: unknown,
  ) =>
    await app.request(path, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { "content-type": "application/json", "x-admin": admin },
      method,
    });

  const announce = async (
    draftRevision = 3,
    requestKey = REQUEST_KEY,
    admin: Admin = "publisher",
  ) =>
    await request(admin, "POST", "/terms/announce", {
      draftRevision,
      requestKey,
    });

  return { announce, build, dispatch, emit, memory, request };
};

const SAVE_BODY = {
  effectiveAt: null,
  revision: 3,
  sourceVersion: 1,
  termsAction: "require",
  translations: [translation("en")],
};

describe("legal admin routes: staff permissions", () => {
  it.each([
    ["GET", "/", undefined, "viewer", "nobody"],
    ["GET", "/terms/draft", undefined, "viewer", "nobody"],
    ["GET", "/terms/versions/1", undefined, "viewer", "nobody"],
    ["PUT", "/terms/draft", SAVE_BODY, "editor", "viewer"],
    [
      "POST",
      "/terms/draft/email-preview",
      { languageCode: "en" },
      "editor",
      "viewer",
    ],
    [
      "POST",
      "/terms/announce",
      { draftRevision: 3, requestKey: REQUEST_KEY },
      "publisher",
      "editor",
    ],
    ["GET", "/terms/versions/1/deliveries", undefined, "records", "viewer"],
    ["GET", "/terms/versions/1/acceptances", undefined, "records", "viewer"],
    ["POST", "/terms/versions/1/deliveries/retry", {}, "retrier", "records"],
  ] as const)(
    "%s %s answers 200 for %s and 403 for %s",
    async (method, path, body, allowed, denied) => {
      const h = await harness();
      const refused = await h.request(denied, method, path, body);

      expect(refused.status).toBe(403);
      expect((await h.request(allowed, method, path, body)).status).toBe(200);
    },
  );
});

describe("saving a draft", () => {
  it("refuses a stale revision with 409 STALE_DRAFT and the current revision", async () => {
    const h = await harness();

    const res = await h.request("editor", "PUT", "/terms/draft", {
      ...SAVE_BODY,
      revision: 2,
    });

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ code: "STALE_DRAFT", revision: 3 });
    expect(h.memory.rows(core_legal_drafts)[0]).toMatchObject({ revision: 3 });
  });

  it("refuses an effective time in the past with 400 EFFECTIVE_AT_IN_PAST", async () => {
    const h = await harness();

    const res = await h.request("editor", "PUT", "/terms/draft", {
      ...SAVE_BODY,
      effectiveAt: PAST.toISOString(),
    });

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "EFFECTIVE_AT_IN_PAST" });
  });

  it("saves the next revision and keeps the text out of the audit log", async () => {
    const h = await harness();

    const res = await h.request("editor", "PUT", "/terms/draft", SAVE_BODY);

    expect(await res.json()).toEqual({ revision: 4 });
    expect(h.memory.rows(core_legal_drafts)[0]).toMatchObject({
      revision: 4,
      termsAction: "require",
      updatedById: ADMIN_IDS.editor,
    });
    const [audit] = h.memory
      .rows(core_audit_logs)
      .filter(row => row.action === "legal.draft_saved");
    expect(audit?.metadata).toMatchObject({ languages: ["en"], revision: 4 });
    expect(JSON.stringify(audit)).not.toContain("Secret body text");
  });

  it("stores the Privacy Policy as inform whatever the form sent", async () => {
    const h = await harness({ draft: null });

    await h.request("editor", "PUT", "/privacy/draft", {
      ...SAVE_BODY,
      revision: 0,
    });

    expect(
      h.memory.rows(core_legal_drafts).find(row => row.kind === "privacy"),
    ).toMatchObject({ revision: 1, termsAction: "inform" });
  });
});

describe("announcing a draft", () => {
  it("writes the version, its campaign, its queue task and an audit entry", async () => {
    const h = await harness();

    const res = await h.announce();

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ replayed: false, version: 2 });
    const created = h.memory
      .rows(core_legal_versions)
      .find(row => row.version === 2);
    expect(created).toMatchObject({
      action: "inform",
      defaultLanguageCode: "en",
      draftRevision: 3,
      publishedById: ADMIN_IDS.publisher,
      requestKey: REQUEST_KEY,
    });
    expect(
      h.memory
        .rows(core_legal_email_campaigns)
        .find(row => row.versionId === created?.id),
    ).toMatchObject({ boundaryUserId: MEMBER.id, status: "fanning_out" });
    expect(h.dispatch).toHaveBeenCalledOnce();
    expect(h.dispatch).toHaveBeenCalledWith(
      expect.anything(),
      { versionId: created?.id },
      expect.objectContaining({
        dedupeKey: `legal-campaign:${String(created?.id)}`,
      }),
    );
    expect(h.memory.rows(core_legal_drafts)[0]).toMatchObject({
      announcedVersion: 2,
    });
    expect(
      h.memory.rows(core_legal_documents).find(row => row.kind === "terms"),
    ).toMatchObject({ lastVersion: 2 });
    expect(
      h.memory
        .rows(core_audit_logs)
        .filter(row => row.action === "legal.version_announced"),
    ).toHaveLength(1);
    expect(h.emit).toHaveBeenCalledWith(
      legalVersionAnnouncedEvent,
      expect.objectContaining({ kind: "terms", version: 2 }),
    );
  });

  it("always makes the first Terms version require acceptance", async () => {
    const h = await harness({ versions: [] });

    await h.announce();

    expect(h.memory.rows(core_legal_versions)).toEqual([
      expect.objectContaining({ action: "require", version: 1 }),
    ]);
  });

  it("replays a retried request with the same key instead of creating a second version", async () => {
    const h = await harness();
    await h.announce();

    const res = await h.announce();

    expect(await res.json()).toMatchObject({ replayed: true, version: 2 });
    expect(h.memory.rows(core_legal_versions)).toHaveLength(2);
    expect(h.dispatch).toHaveBeenCalledOnce();
    expect(h.emit).toHaveBeenCalledOnce();
  });

  it("replays an announced draft revision under a new key", async () => {
    const h = await harness();
    await h.announce();

    const res = await h.announce(3, "2b3c4d5e-6f70-4812-9a3b-4c5d6e7f8091");

    expect(await res.json()).toMatchObject({ replayed: true, version: 2 });
    expect(h.memory.rows(core_legal_versions)).toHaveLength(2);
  });

  it.each([
    [
      "a stale draft revision",
      {},
      2,
      409,
      { code: "STALE_DRAFT", revision: 3 },
    ],
    [
      "no transactional email adapter",
      { withEmail: false },
      3,
      400,
      { code: "EMAIL_UNAVAILABLE" },
    ],
    [
      "translations missing their summary",
      {
        draft: {
          kind: "terms",
          revision: 3,
          translations: [translation("en", { summary: "" })],
          updatedAt: PAST,
        },
      },
      3,
      400,
      {
        code: "INCOMPLETE_TRANSLATIONS",
        issues: [{ field: "summary", languageCode: "en" }],
      },
    ],
    [
      "an effective time that passed since the draft was saved",
      {
        draft: {
          effectiveAt: PAST,
          kind: "terms",
          revision: 3,
          translations: [translation("en")],
          updatedAt: PAST,
        },
      },
      3,
      400,
      { code: "EFFECTIVE_AT_IN_PAST" },
    ],
    ["nothing saved yet", { draft: null }, 1, 404, { code: "NO_DRAFT" }],
  ] as const)(
    "refuses %s and writes nothing",
    async (_label, options, draftRevision, status, body) => {
      const h = await harness(options);
      const versionsBefore = h.memory.rows(core_legal_versions).length;

      const res = await h.announce(draftRevision);

      expect(res.status).toBe(status);
      expect(await res.json()).toMatchObject(body);
      expect(h.memory.rows(core_legal_versions)).toHaveLength(versionsBefore);
      expect(h.dispatch).not.toHaveBeenCalled();
    },
  );

  it("rolls the whole announcement back when the campaign task cannot be queued", async () => {
    const h = await harness({ failDispatch: true });

    const res = await h.announce();

    expect(res.status).toBe(500);
    expect(h.memory.rows(core_legal_versions)).toHaveLength(1);
    expect(h.memory.rows(core_legal_email_campaigns)).toHaveLength(1);
    expect(h.memory.rows(core_legal_drafts)[0]).toMatchObject({
      announcedVersion: null,
    });
    expect(
      h.memory.rows(core_legal_documents).find(row => row.kind === "terms"),
    ).toMatchObject({ lastVersion: 1 });
    expect(h.emit).not.toHaveBeenCalled();
  });
});

it("keeps historical status and per-version counts when reviewing a single version", async () => {
  const h = await harness({
    versions: [
      versionRow({ publishedById: ADMIN_IDS.editor }),
      versionRow({ id: 2, version: 2 }),
    ],
    deliveries: [
      { id: 1, versionId: 1, status: "accepted" },
      { id: 2, versionId: 2, status: "failed" },
    ],
  });
  const result = await h.request("viewer", "GET", "/terms/versions/1");
  expect(await result.json()).toMatchObject({
    status: "archived",
    publishedBy: { id: ADMIN_IDS.editor, name: "editor" },
    campaign: { status: "done" },
    deliveries: { accepted: 1, failed: 0 },
  });
});

describe("delivery records", () => {
  const delivery = (id: number, status: string, userId = MEMBER.id) => ({
    attempts: status === "failed" ? 5 : 1,
    id,
    lastError: status === "failed" ? "provider rejected" : null,
    nextAttemptAt: PAST,
    status,
    updatedAt: PAST,
    userId,
    versionId: 1,
  });

  it("lists deliveries without recipient addresses", async () => {
    const h = await harness({ deliveries: [delivery(1, "accepted")] });

    const res = await h.request(
      "records",
      "GET",
      "/terms/versions/1/deliveries",
    );
    const text = await res.text();

    expect(JSON.parse(text)).toMatchObject({
      items: [{ id: 1, status: "accepted", user: { id: MEMBER.id } }],
    });
    expect(text).not.toContain(MEMBER.email);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("queues failed deliveries again with fresh attempts and restarts the campaign", async () => {
    const h = await harness({
      deliveries: [
        delivery(1, "failed"),
        delivery(2, "accepted", ADMIN_IDS.viewer),
        delivery(3, "failed", ADMIN_IDS.editor),
      ],
    });

    const res = await h.request(
      "retrier",
      "POST",
      "/terms/versions/1/deliveries/retry",
      { ids: [1, 2] },
    );

    expect(await res.json()).toEqual({ retried: 1 });
    const rows = h.memory.rows(core_legal_email_deliveries);
    expect(rows.map(row => [row.id, row.status, row.attempts])).toEqual([
      [1, "queued", 0],
      [2, "accepted", 1],
      [3, "failed", 5],
    ]);
    expect(rows[0]?.lastError).toBeNull();
    expect(h.memory.rows(core_legal_email_campaigns)[0]).toMatchObject({
      completedAt: null,
      status: "sending",
    });
    expect(h.dispatch).toHaveBeenCalledOnce();
  });

  it("does nothing when no delivery failed", async () => {
    const h = await harness({ deliveries: [delivery(1, "accepted")] });

    const res = await h.request(
      "retrier",
      "POST",
      "/terms/versions/1/deliveries/retry",
      {},
    );

    expect(await res.json()).toEqual({ retried: 0 });
    expect(h.memory.rows(core_legal_email_campaigns)[0]).toMatchObject({
      status: "done",
    });
    expect(h.dispatch).not.toHaveBeenCalled();
  });
});
