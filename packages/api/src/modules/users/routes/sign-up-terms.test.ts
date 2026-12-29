import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { EnvVariablesVitNode } from "@/middlewares/global.middleware";

import {
  core_legal_acceptances,
  core_legal_documents,
  core_legal_versions,
} from "@/database/legal";
import { core_roles } from "@/database/roles";
import { core_sessions } from "@/database/sessions";
import { core_users } from "@/database/users";
import { legalTermsAcceptedEvent } from "@/events/legal";
import { SessionModel } from "@/models/session";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { SESSION_AUTHORIZATION } from "@/tests/sessions";

import { signUpRoute } from "./sign-up.route";

const PAST = new Date("2026-01-01T00:00:00.000Z");
const LATER_PAST = new Date("2026-03-01T00:00:00.000Z");
const FUTURE = new Date("2099-01-01T00:00:00.000Z");

const SIGN_UP = {
  email: "fresh@example.com",
  name: "fresh",
  password: "Test123!",
};

const termsVersion = (id: number, effectiveAt: Date) => ({
  action: "require",
  announcedAt: PAST,
  defaultLanguageCode: "en",
  draftRevision: id,
  effectiveAt,
  id,
  kind: "terms",
  requestKey: `00000000-0000-4000-8000-00000000000${String(id)}`,
  translations: [
    {
      acceptanceLabel: "I accept",
      body: { type: "doc", content: [] },
      languageCode: "en",
      summary: "Summary",
      title: "Terms",
    },
  ],
  version: id,
});

const harness = (
  versions = [termsVersion(1, PAST), termsVersion(2, LATER_PAST)],
) => {
  const memory = createMemoryDb([
    [
      core_roles,
      [
        { default: false, id: 1, root: true },
        { default: true, id: 2, root: false },
      ],
    ],
    [core_users, []],
    [core_sessions, []],
    [core_legal_documents, [{ kind: "terms", lastVersion: versions.length }]],
    [core_legal_versions, versions],
    [core_legal_acceptances, []],
  ]);
  const emit = vi.fn(async () => Promise.resolve(undefined));
  vi.spyOn(SessionModel.prototype, "createSessionByUserId").mockResolvedValue({
    token: "session-token",
  });

  const app = new OpenAPIHono();
  app.onError((error, c) =>
    error instanceof HTTPException
      ? error.getResponse()
      : c.json({ error: "internal" }, 500),
  );
  app.use("*", async (c, next) => {
    c.set("core", {
      authorization: SESSION_AUTHORIZATION,
    } as unknown as EnvVariablesVitNode["core"]);
    c.set("cache", createTestCache());
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("events", { emit } as unknown as Context["var"]["events"]);
    c.set("ipAddress", "203.0.113.7");
    c.set("user", null as Context["var"]["user"]);
    await next();
  });
  app.openapi(signUpRoute.route, signUpRoute.handler);

  const signUp = async (body: Record<string, unknown>) =>
    await app.request("/sign_up", {
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" },
      method: "POST",
    });

  return { emit, memory, signUp };
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("signing up while a Terms version is effective", () => {
  it("refuses a form that accepted no Terms with 403 TERMS_ACCEPTANCE_REQUIRED", async () => {
    const h = harness();

    const res = await h.signUp(SIGN_UP);

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      code: "TERMS_ACCEPTANCE_REQUIRED",
      effectiveVersion: 2,
    });
    expect(h.memory.rows(core_users)).toEqual([]);
  });

  it("refuses a superseded version with 409 and does not create the account", async () => {
    const h = harness();

    const res = await h.signUp({
      ...SIGN_UP,
      terms: { accepted: true, languageCode: "en", version: 1 },
    });

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      code: "TERMS_VERSION_SUPERSEDED",
      effectiveVersion: 2,
    });
    expect(h.memory.rows(core_users)).toEqual([]);
    expect(h.memory.rows(core_legal_acceptances)).toEqual([]);
  });

  it("records the acceptance with the account", async () => {
    const h = harness();

    const res = await h.signUp({
      ...SIGN_UP,
      terms: { accepted: true, languageCode: "en", version: 2 },
    });

    expect(res.status).toBe(201);
    const [account] = h.memory.rows(core_users);
    expect(h.memory.rows(core_legal_acceptances)).toEqual([
      expect.objectContaining({
        source: "sign_up",
        userId: account?.id,
        versionId: 2,
      }),
    ]);
    expect(h.emit).toHaveBeenCalledWith(
      legalTermsAcceptedEvent,
      expect.objectContaining({ source: "sign_up", userId: account?.id }),
    );
  });
});

describe("signing up before any Terms version is effective", () => {
  it("creates the account without an acceptance, ignoring a submitted version", async () => {
    const h = harness([termsVersion(1, FUTURE)]);

    const res = await h.signUp({
      ...SIGN_UP,
      terms: { accepted: true, languageCode: "en", version: 1 },
    });

    expect(res.status).toBe(201);
    expect(h.memory.rows(core_users)).toHaveLength(1);
    expect(h.memory.rows(core_legal_acceptances)).toEqual([]);
  });
});
