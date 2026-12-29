import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { CookieConsentServerIntegration } from "@/lib/cookie-consent.server";

import {
  core_cookie_consent_records,
  core_cookie_consent_settings,
} from "@/database/cookie-consent";
import { core_secrets } from "@/database/secrets";
import {
  defineCookieConsentEvent,
  defineCookieConsentIntegration,
} from "@/lib/cookie-consent";
import {
  captureCookieConsentReceipt,
  deleteExpiredCookieConsentRecords,
  recheckCookieConsentReceipt,
  trackServerCookieConsentEvent,
} from "@/lib/cookie-consent.server";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";

import { cookieConsentConfigRoute } from "./config.route";
import {
  forgetCookieConsentRoute,
  showCookieConsentRoute,
  updateCookieConsentRoute,
} from "./consent.routes";

const stats = defineCookieConsentIntegration({
  id: "test-stats",
  service: "Test stats",
  provider: { name: "Test Ltd." },
  purposes: ["analytics"],
  revision: 1,
  description: "Counts visits.",
  storage: [],
  events: ["checkout.created"],
  cleanup: { storage: "complete" },
});

const ads = defineCookieConsentIntegration({
  ...stats,
  id: "test-ads",
  purposes: ["marketing"],
  service: "Test ads",
});

const checkoutCreated = defineCookieConsentEvent("checkout.created", {
  purpose: "analytics",
  payload: z.object({ itemId: z.string() }),
});

const createWorld = ({
  enabled = ["test-stats", "test-ads"],
  statsRevision = 1,
}: { enabled?: string[]; statsRevision?: number } = {}) => {
  const handled: unknown[] = [];
  const integrations: CookieConsentServerIntegration[] = [
    {
      descriptor: { ...stats, revision: statsRevision },
      handle: (_c, event) => {
        handled.push(event);
      },
    },
    { descriptor: ads, handle: () => undefined },
  ];
  const memory = createMemoryDb([
    [core_secrets, []],
    [
      core_cookie_consent_settings,
      [
        {
          copy: {},
          enabledIntegrations: enabled,
          id: 1,
          lifetimeDays: 30,
          policyUrl: null,
          revision: 1,
          updatedAt: new Date(),
          updatedById: null,
        },
      ],
    ],
    [core_cookie_consent_records, []],
  ]);
  const emitted: unknown[] = [];
  const core = {
    authorization: {
      adminCookieName: "vitnode_auth_admin",
      cookie_expires: 86_400_000,
      cookieDomain: undefined,
      cookieName: "vitnode_auth",
      cookieSecure: true,
      deviceCookieExpires: 86_400_000,
      deviceCookieName: "vitnode_device",
    },
    cookieConsent: { integrations, recordRetentionDays: 10 },
  };

  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("cache", createTestCache());
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    c.set("core", core as unknown as Context["var"]["core"]);
    c.set("events", {
      emit: async (_event: unknown, payload: unknown) => {
        emitted.push(payload);
        await Promise.resolve();
      },
    } as unknown as Context["var"]["events"]);
    await next();
  });
  const privacy = new OpenAPIHono();
  for (const built of [
    cookieConsentConfigRoute,
    showCookieConsentRoute,
    updateCookieConsentRoute,
    forgetCookieConsentRoute,
  ]) {
    privacy.openapi(built.route, built.handler as never);
  }
  // A server-side event, as a plugin route would send it.
  privacy.post("/purchase", async c => {
    const delivered = await trackServerCookieConsentEvent(c, checkoutCreated, {
      itemId: "sticker-pack",
      // Not in the event's schema: dropped before any integration sees it.
      email: "someone@example.com",
    } as { itemId: string });

    return c.json({ delivered, receipt: await captureCookieConsentReceipt(c) });
  });
  privacy.post("/recheck", async c => {
    const receipt = await c.req.json<{ id: string; revision: number }>();

    return c.json({
      allowed: await recheckCookieConsentReceipt(c, receipt, "analytics"),
    });
  });
  app.route("/privacy", privacy);

  let cookie = "";
  const request = async (
    method: string,
    path: string,
    body?: object,
    headers: Record<string, string> = {},
  ) => {
    const response = await app.request(`/privacy${path}`, {
      ...(body ? { body: JSON.stringify(body) } : {}),
      headers: {
        "Content-Type": "application/json",
        ...(cookie ? { cookie } : {}),
        ...headers,
      },
      method,
    });
    const set = response.headers.get("set-cookie");
    if (set) {
      const value = set.split(";")[0] ?? "";
      cookie = value.endsWith("=") ? "" : value;
    }

    return response;
  };
  const config = async () =>
    (await (await request("GET", "/config")).json()) as { version: string };
  const choose = async (action: string, purposes?: Record<string, boolean>) =>
    await request("PUT", "/consent", {
      action,
      policyVersion: (await config()).version,
      purposes,
      source: "banner",
    });

  return {
    choose,
    config,
    cookie: () => cookie,
    emitted,
    handled,
    memory,
    request,
    setCookie: (value: string) => {
      cookie = value;
    },
  };
};

describe("Cookie consent routes", () => {
  let world: ReturnType<typeof createWorld>;
  beforeEach(() => {
    world = createWorld();
  });

  it("serves the same public config to everyone, without receipts", async () => {
    const response = await world.request("GET", "/config");
    const body = await response.json();

    expect(response.headers.get("cache-control")).toContain("public");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(body.purposes.map((purpose: { id: string }) => purpose.id)).toEqual([
      "analytics",
      "marketing",
    ]);
    expect(JSON.stringify(body)).not.toContain("receipt");
  });

  it("hides disabled and unconfigured integrations and their purposes", async () => {
    const body = await (
      await createWorld({ enabled: ["test-stats"] }).request("GET", "/config")
    ).json();

    expect(body.integrations.map((entry: { id: string }) => entry.id)).toEqual([
      "test-stats",
    ]);
    expect(body.purposes.map((purpose: { id: string }) => purpose.id)).toEqual([
      "analytics",
    ]);
  });

  it("records a minimal pseudonymous proof and sets a signed private cookie", async () => {
    const response = await world.choose("save", { analytics: true });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/^vitnode_consent=/);
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Secure");
    expect(setCookie).not.toContain("HttpOnly");
    expect(await response.json()).toMatchObject({
      granted: ["analytics"],
      state: "chosen",
    });
    const [record] = world.memory.rows(core_cookie_consent_records);
    expect(Object.keys(record ?? {}).sort()).toEqual([
      "action",
      "createdAt",
      "expiresAt",
      "id",
      "policyVersion",
      "purposes",
      "receiptId",
      "revision",
      "source",
    ]);
    expect(record).toMatchObject({
      action: "save",
      purposes: { analytics: true, marketing: false },
      revision: 1,
    });
    expect(world.emitted).toEqual([
      expect.objectContaining({ action: "save", granted: ["analytics"] }),
    ]);
  });

  it("keeps one receipt and adds a revision per change", async () => {
    await world.choose("accept_all");
    await world.choose("withdraw");

    const rows = world.memory.rows(core_cookie_consent_records);
    expect(rows.map(row => [row.revision, row.action])).toEqual([
      [1, "accept_all"],
      [2, "withdraw"],
    ]);
    expect(new Set(rows.map(row => row.receiptId)).size).toBe(1);
    expect(await (await world.request("GET", "/consent")).json()).toMatchObject(
      { granted: [], state: "withdrawn" },
    );
  });

  it("refuses a choice made against an older policy version", async () => {
    const response = await world.request("PUT", "/consent", {
      action: "accept_all",
      policyVersion: "0000000000000000",
      source: "banner",
    });

    expect(response.status).toBe(409);
    expect(world.cookie()).toBe("");
    expect(world.memory.rows(core_cookie_consent_records)).toEqual([]);
  });

  it("never trusts a cookie whose signature does not hold", async () => {
    await world.choose("accept_all");
    const [body] = world.cookie().split("=")[1]?.split(".") ?? [];
    world.setCookie(`vitnode_consent=${body}.forged`);

    expect(await (await world.request("GET", "/consent")).json()).toMatchObject(
      { granted: [], state: "unknown" },
    );
    expect(await (await world.request("POST", "/purchase")).json()).toEqual({
      delivered: [],
      receipt: null,
    });
  });

  it("ignores a replayed cookie once a newer revision was stored", async () => {
    await world.choose("accept_all");
    const granted = world.cookie();
    await world.choose("reject_optional");
    world.setCookie(granted);

    expect(
      await (await world.request("POST", "/purchase")).json(),
    ).toMatchObject({ delivered: [] });
    expect(world.handled).toEqual([]);
  });

  it("sends a server event once, with the allowlisted payload, only under a grant", async () => {
    expect(
      await (await world.request("POST", "/purchase")).json(),
    ).toMatchObject({ delivered: [] });
    await world.choose("save", { marketing: true });
    expect(
      await (await world.request("POST", "/purchase")).json(),
    ).toMatchObject({ delivered: [] });

    await world.choose("save", { analytics: true });
    const response = await world.request("POST", "/purchase", undefined, {
      // A client-sent flag is never proof of anything.
      "x-consent-analytics": "granted",
    });

    expect(await response.json()).toMatchObject({ delivered: ["test-stats"] });
    expect(world.handled).toEqual([
      {
        name: "checkout.created",
        payload: { itemId: "sticker-pack" },
        receipt: expect.objectContaining({ revision: 2 }),
      },
    ]);
  });

  it("re-checks a captured receipt when deferred work runs", async () => {
    await world.choose("accept_all");
    const { receipt } = (await (
      await world.request("POST", "/purchase")
    ).json()) as { receipt: { id: string; revision: number } };
    const recheck = async () =>
      (await (await world.request("POST", "/recheck", receipt)).json()) as {
        allowed: boolean;
      };

    expect(await recheck()).toEqual({ allowed: true });
    await world.choose("withdraw");
    expect(await recheck()).toEqual({ allowed: false });
  });

  it("re-asks about a purpose after a material change of its integration", async () => {
    await world.choose("accept_all");
    const cookie = world.cookie();
    const changed = createWorld({ statsRevision: 2 });
    // The same browser on an install whose stats integration was revised.
    changed.setCookie(cookie);

    const view = await (await changed.request("GET", "/consent")).json();
    expect(view).toMatchObject({ pending: ["analytics", "marketing"] });
  });

  it("forgets a choice: deletes its records and clears the cookie", async () => {
    await world.choose("accept_all");
    await world.choose("save", { analytics: true });
    const response = await world.request("DELETE", "/consent");

    expect(await response.json()).toEqual({ deleted: 2 });
    expect(response.headers.get("set-cookie")).toMatch(/vitnode_consent=;/);
    expect(world.memory.rows(core_cookie_consent_records)).toEqual([]);
    expect(await (await world.request("GET", "/consent")).json()).toMatchObject(
      { state: "unknown" },
    );
  });
});

describe("deleteExpiredCookieConsentRecords", () => {
  it("deletes only records past the retention period after expiry", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-03-01T00:00:00Z"));
    const day = 86_400_000;
    const now = Date.now();
    const memory = createMemoryDb([
      [
        core_cookie_consent_records,
        [11, 9, -5].map((daysAgo, index) => ({
          action: "accept_all",
          createdAt: new Date(now - 200 * day),
          expiresAt: new Date(now - daysAgo * day),
          id: index + 1,
          policyVersion: "v",
          purposes: {},
          receiptId: `0b6f2f5c-7a8e-4f43-9b1e-2b0d6b8c1a1${String(index)}`,
          revision: 1,
          source: "banner",
        })),
      ],
    ]);
    const c = {
      get: (key: string) =>
        key === "db"
          ? memory.db
          : { cookieConsent: { integrations: [], recordRetentionDays: 10 } },
    } as unknown as Context;

    expect(await deleteExpiredCookieConsentRecords(c)).toBe(1);
    expect(memory.rows(core_cookie_consent_records).map(row => row.id)).toEqual(
      [2, 3],
    );
    vi.useRealTimers();
  });
});
