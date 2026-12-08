import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it, vi } from "vitest";

import type { LegalTranslation } from "@/lib/legal";

import {
  core_legal_acceptances,
  core_legal_documents,
  core_legal_notice_dismissals,
  core_legal_versions,
} from "@/database/legal";
import { core_users } from "@/database/users";
import { legalTermsAcceptedEvent } from "@/events/legal";
import { createMemoryDb } from "@/tests/memory-db";

import { acceptTermsRoute, dismissPrivacyNoticeRoute } from "./member.routes";

const MEMBER_ID = 7;
const PAST = new Date("2026-01-01T00:00:00.000Z");
const LATER_PAST = new Date("2026-03-01T00:00:00.000Z");
const FUTURE = new Date("2099-01-01T00:00:00.000Z");

const translation = (languageCode: string): LegalTranslation => ({
  acceptanceLabel: "I accept",
  body: { type: "doc", content: [] },
  languageCode,
  summary: "Summary",
  title: "Terms",
});

const versionRow = (
  id: number,
  kind: "privacy" | "terms",
  version: number,
  effectiveAt: Date,
) => ({
  action: kind === "terms" ? "require" : "inform",
  announcedAt: PAST,
  defaultLanguageCode: "en",
  draftRevision: id,
  effectiveAt,
  id,
  kind,
  requestKey: `00000000-0000-4000-8000-00000000000${String(id)}`,
  translations: [translation("en"), translation("pl")],
  version,
});

const harness = ({ signedIn = true }: { signedIn?: boolean } = {}) => {
  const memory = createMemoryDb([
    [core_users, [{ id: MEMBER_ID, name: "member", nameCode: "member" }]],
    [
      core_legal_documents,
      [
        { kind: "terms", lastVersion: 3, updatedAt: PAST },
        { kind: "privacy", lastVersion: 1, updatedAt: PAST },
      ],
    ],
    [
      core_legal_versions,
      [
        versionRow(1, "terms", 1, PAST),
        versionRow(2, "terms", 2, LATER_PAST),
        versionRow(3, "terms", 3, FUTURE),
        versionRow(4, "privacy", 1, PAST),
      ],
    ],
    [core_legal_acceptances, []],
    [core_legal_notice_dismissals, []],
  ]);
  const emit = vi.fn(async () => Promise.resolve(undefined));

  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("events", { emit } as unknown as Context["var"]["events"]);
    c.set(
      "user",
      (signedIn ? { id: MEMBER_ID } : null) as Context["var"]["user"],
    );
    await next();
  });
  for (const built of [acceptTermsRoute, dismissPrivacyNoticeRoute]) {
    app.openapi(built.route, built.handler);
  }

  const post = async (path: string, body: unknown) =>
    await app.request(path, {
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
      method: "POST",
    });
  const accept = async (version: number, languageCode = "pl") =>
    await post("/terms/accept", { accepted: true, languageCode, version });

  return { accept, emit, memory, post };
};

describe("accepting the Terms", () => {
  it("records the effective version in the language shown", async () => {
    const h = harness();

    const res = await h.accept(2);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      created: true,
      languageCode: "pl",
      version: 2,
    });
    expect(h.memory.rows(core_legal_acceptances)).toEqual([
      expect.objectContaining({
        languageCode: "pl",
        source: "prompt",
        userId: MEMBER_ID,
        versionId: 2,
      }),
    ]);
    expect(h.emit).toHaveBeenCalledWith(
      legalTermsAcceptedEvent,
      expect.objectContaining({ source: "prompt", version: 2 }),
    );
  });

  it("records a language the version was not published in as its frozen default", async () => {
    const h = harness();

    const res = await h.accept(2, "de");

    expect(await res.json()).toMatchObject({ languageCode: "en" });
  });

  it("is idempotent: a repeat keeps the first record and emits nothing", async () => {
    const h = harness();
    await h.accept(2, "pl");

    const res = await h.accept(2, "en");

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ created: false });
    expect(h.memory.rows(core_legal_acceptances)).toEqual([
      expect.objectContaining({ languageCode: "pl" }),
    ]);
    expect(h.emit).toHaveBeenCalledOnce();
  });

  it.each([
    ["an older version", 1],
    ["an upcoming version", 3],
  ])(
    "refuses %s with 409 TERMS_VERSION_SUPERSEDED naming the effective one",
    async (_label, version) => {
      const h = harness();

      const res = await h.accept(version);

      expect(res.status).toBe(409);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual({
        code: "TERMS_VERSION_SUPERSEDED",
        effectiveVersion: 2,
      });
      expect(h.memory.rows(core_legal_acceptances)).toEqual([]);
    },
  );

  it("refuses a guest with 401", async () => {
    const h = harness({ signedIn: false });

    expect((await h.accept(2)).status).toBe(401);
  });
});

describe("dismissing the Privacy Policy notice", () => {
  it("writes a dismissal, never an acceptance, once", async () => {
    const h = harness();

    expect((await h.post("/privacy/dismiss", { version: 1 })).status).toBe(204);
    await h.post("/privacy/dismiss", { version: 1 });

    expect(h.memory.rows(core_legal_notice_dismissals)).toEqual([
      expect.objectContaining({ userId: MEMBER_ID, versionId: 4 }),
    ]);
    expect(h.memory.rows(core_legal_acceptances)).toEqual([]);
    expect(h.emit).toHaveBeenCalledOnce();
  });

  it("answers 404 for a version that was never announced", async () => {
    const h = harness();

    expect((await h.post("/privacy/dismiss", { version: 9 })).status).toBe(404);
  });
});
