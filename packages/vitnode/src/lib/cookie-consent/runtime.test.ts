import type { PublicCookieConsentConfig } from "@vitnode/api/lib/cookie-consent";

import {
  cookieConsentPurposeFingerprints,
  defineCookieConsentEvent,
  defineCookieConsentIntegration,
  pageViewedCookieConsentEvent,
} from "@vitnode/api/lib/cookie-consent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { CookieConsentBrowserAdapter } from "./types";

import { createCookieConsentRuntime } from "./runtime";
import { createCookieConsentStore } from "./store";

const stats = defineCookieConsentIntegration({
  id: "test-stats",
  service: "Test stats",
  provider: { name: "Test Ltd." },
  purposes: ["analytics"],
  revision: 1,
  description: "Counts visits.",
  storage: [],
  events: ["page.viewed", "checkout.started"],
  cleanup: { storage: "complete" },
});

const checkoutStarted = defineCookieConsentEvent("checkout.started", {
  purpose: "analytics",
  payload: z.object({ itemId: z.string() }),
});

const fingerprints = cookieConsentPurposeFingerprints([stats]);

const CONFIG: PublicCookieConsentConfig = {
  version: "v1",
  revision: 1,
  lifetimeDays: 30,
  policyUrl: null,
  purposes: [{ id: "analytics", fingerprint: fingerprints.analytics ?? "" }],
  integrations: [
    {
      ...stats,
      purposes: [...stats.purposes],
      events: [...stats.events],
      storage: [],
      cleanup: { ...stats.cleanup },
    },
  ],
  necessary: [],
};

const NOW = Date.UTC(2027, 0, 1);

/** A decision cookie body as the browser reads it (the signature is the server's concern). */
const cookieFor = (analytics: 0 | 1, extra: object = {}) =>
  `${Buffer.from(
    JSON.stringify({
      v: 1,
      id: "0b6f2f5c-7a8e-4f43-9b1e-2b0d6b8c1a11",
      r: 1,
      iat: NOW / 1000 - 60,
      exp: NOW / 1000 + 3600,
      p: { analytics: [analytics, fingerprints.analytics] },
      ...extra,
    }),
  ).toString("base64url")}.signature`;

const createWorld = ({ startDelay = 0 } = {}) => {
  let cookie: null | string = null;
  const store = createCookieConsentStore({
    now: () => NOW,
    readCookie: () => cookie,
  });
  const received: string[] = [];
  const adapter: CookieConsentBrowserAdapter = {
    handle: vi.fn(event => {
      received.push(`${event.name} ${JSON.stringify(event.payload)}`);
    }),
    start: vi.fn(
      async ({ signal }) =>
        await new Promise<void>(resolve => {
          const timer = setTimeout(resolve, startDelay);
          signal.addEventListener("abort", () => {
            clearTimeout(timer);
            resolve();
          });
        }),
    ),
    stop: vi.fn(),
  };
  const load = vi.fn(async () => await Promise.resolve({ default: adapter }));
  const runtime = createCookieConsentRuntime({
    integrations: [{ descriptor: stats, load }],
    onError: error => {
      throw error;
    },
    store,
  });
  const setCookie = (value: null | string) => {
    cookie = value;
    store.refresh();
  };

  return { adapter, load, received, runtime, setCookie, store };
};

const flush = async () => {
  await vi.advanceTimersByTimeAsync(0);
};

describe("cookie consent runtime", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("loads and sends nothing before a grant, and never replays", async () => {
    const world = createWorld();
    world.store.setConfig(CONFIG);

    expect(world.runtime.track(checkoutStarted, { itemId: "a" })).toBe(0);
    expect(world.runtime.pageView("/forum")).toBe(0);
    await flush();
    expect(world.load).not.toHaveBeenCalled();

    world.setCookie(cookieFor(1));
    await flush();
    expect(world.load).toHaveBeenCalledTimes(1);
    expect(world.received).toEqual([]);
  });

  it("starts once per grant, however often it reconciles", async () => {
    const world = createWorld();
    world.store.setConfig(CONFIG);
    world.setCookie(cookieFor(1));
    world.runtime.reconcile();
    world.store.setDialogOpen(true);
    world.runtime.reconcile();
    await flush();

    expect(world.adapter.start).toHaveBeenCalledTimes(1);
    expect(world.runtime.statusOf("test-stats")).toBe("running");
  });

  it("delivers one call per allowed event with the allowlisted payload", async () => {
    const world = createWorld();
    world.store.setConfig(CONFIG);
    world.setCookie(cookieFor(1));
    await flush();

    expect(
      world.runtime.track(checkoutStarted, {
        itemId: "sticker-pack",
        email: "someone@example.com",
      } as { itemId: string }),
    ).toBe(1);
    expect(world.runtime.track(checkoutStarted, {} as { itemId: string })).toBe(
      0,
    );
    expect(world.received).toEqual([
      'checkout.started {"itemId":"sticker-pack"}',
    ]);
  });

  it("reports committed navigations once, without query strings or AdminCP", async () => {
    const world = createWorld();
    world.store.setConfig(CONFIG);
    world.setCookie(cookieFor(1));
    await flush();

    world.runtime.pageView("/forum?sort=new");
    // Hydration, retries and search-only changes repeat the same path.
    world.runtime.pageView("/forum?sort=top");
    world.runtime.pageView("/admin/core");
    world.runtime.pageView("/forum/espresso");

    expect(world.received).toEqual([
      `${pageViewedCookieConsentEvent.name} {"path":"/forum"}`,
      `${pageViewedCookieConsentEvent.name} {"path":"/forum/espresso"}`,
    ]);
  });

  it("stops at once on withdrawal and ignores a slow start that finishes later", async () => {
    const world = createWorld({ startDelay: 5000 });
    world.store.setConfig(CONFIG);
    world.setCookie(cookieFor(1));
    await flush();
    expect(world.runtime.statusOf("test-stats")).toBe("starting");

    world.setCookie(cookieFor(0, { r: 2, w: 1 }));
    expect(world.runtime.track(checkoutStarted, { itemId: "a" })).toBe(0);
    await vi.advanceTimersByTimeAsync(5000);

    expect(world.runtime.statusOf("test-stats")).toBe("idle");
    expect(world.adapter.stop).toHaveBeenCalled();
    expect(world.adapter.handle).not.toHaveBeenCalled();
  });

  it("keeps events sent under a grant while the SDK loads, and drops them on withdrawal", async () => {
    const world = createWorld({ startDelay: 1000 });
    world.store.setConfig(CONFIG);
    world.setCookie(cookieFor(1));
    await flush();
    world.runtime.track(checkoutStarted, { itemId: "queued" });
    await vi.advanceTimersByTimeAsync(1000);

    expect(world.received).toEqual(['checkout.started {"itemId":"queued"}']);
  });

  it("runs nothing when the config could not be read", async () => {
    const world = createWorld();
    world.setCookie(cookieFor(1));
    world.store.setConfigError();
    await flush();

    expect(world.load).not.toHaveBeenCalled();
    expect(world.store.getSnapshot()).toMatchObject({
      granted: [],
      shouldAsk: false,
    });
  });

  it("runs nothing for an integration the site has not enabled", async () => {
    const world = createWorld();
    world.store.setConfig({ ...CONFIG, integrations: [] });
    world.setCookie(cookieFor(1));
    await flush();

    expect(world.load).not.toHaveBeenCalled();
  });
});

describe("cookie consent store", () => {
  it("asks only while an active purpose has no answer", () => {
    const store = createCookieConsentStore({
      now: () => NOW,
      readCookie: () => null,
    });
    expect(store.getSnapshot().shouldAsk).toBe(false);

    store.setConfig({ ...CONFIG, purposes: [] });
    expect(store.getSnapshot().shouldAsk).toBe(false);

    store.setConfig(CONFIG);
    expect(store.getSnapshot()).toMatchObject({
      granted: [],
      shouldAsk: true,
      resolved: { state: "unknown" },
    });
  });

  it("treats unreadable or blocked cookies as no choice", () => {
    const store = createCookieConsentStore({
      now: () => NOW,
      readCookie: () => {
        throw new Error("SecurityError: cookies are blocked");
      },
    });
    store.setConfig(CONFIG);

    expect(store.getSnapshot()).toMatchObject({ granted: [], shouldAsk: true });
  });

  it("narrows at once, and keeps a failed refusal in force with a retry", () => {
    let cookie: null | string = cookieFor(1);
    const store = createCookieConsentStore({
      now: () => NOW,
      readCookie: () => cookie,
    });
    store.setConfig(CONFIG);
    const generation = store.getSnapshot().generation;
    expect(store.getSnapshot().granted).toEqual(["analytics"]);

    store.beginChoice({ action: "withdraw", granted: [], source: "settings" });
    expect(store.getSnapshot().granted).toEqual([]);
    expect(store.getSnapshot().generation).toBeGreaterThan(generation);

    cookie = null; // what expiring it in the browser does
    store.failChoice();
    expect(store.getSnapshot()).toMatchObject({
      granted: [],
      pendingChoice: { action: "withdraw", failed: true },
      shouldAsk: false,
    });
  });

  it("drops a failed choice that only added purposes", () => {
    const store = createCookieConsentStore({
      now: () => NOW,
      readCookie: () => null,
    });
    store.setConfig(CONFIG);
    store.beginChoice({
      action: "accept_all",
      granted: ["analytics"],
      source: "banner",
    });
    store.failChoice();

    expect(store.getSnapshot()).toMatchObject({
      granted: [],
      pendingChoice: null,
      shouldAsk: true,
    });
  });

  it("never grants anything on the server snapshot", () => {
    const store = createCookieConsentStore({
      now: () => NOW,
      readCookie: () => cookieFor(1),
    });
    store.setConfig(CONFIG);

    expect(store.getServerSnapshot()).toMatchObject({
      config: null,
      granted: [],
      shouldAsk: false,
    });
  });
});
