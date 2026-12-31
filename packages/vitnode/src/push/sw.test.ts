import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

import type { PushServiceWorkerScope } from "./sw";

import { buildPushServiceWorkerSource, pushServiceWorker } from "./sw";

const ORIGIN = "https://forum.example";

const createScope = (windows: { url: string }[] = []) => {
  const listeners = new Map<string, (event: unknown) => void>();
  const opened: string[] = [];
  const navigated: string[] = [];
  const scope = {
    addEventListener: (type: string, listener: (event: unknown) => void) => {
      listeners.set(type, listener);
    },
    clients: {
      claim: async () => {},
      matchAll: async () =>
        await Promise.resolve(
          windows.map(window => ({
            focus: async () => {},
            navigate: async (url: string) => {
              navigated.push(url);
              await Promise.resolve();
            },
            url: window.url,
          })),
        ),
      openWindow: async (url: string) => {
        opened.push(url);
        await Promise.resolve();
      },
    },
    location: { origin: ORIGIN },
    registration: { showNotification: vi.fn(async () => {}) },
    skipWaiting: async () => {},
  };

  const dispatch = async (type: string, event: object) => {
    let pending: Promise<unknown> = Promise.resolve();
    listeners.get(type)?.({
      ...event,
      waitUntil: (promise: Promise<unknown>) => {
        pending = promise;
      },
    });
    await pending;
  };

  return {
    dispatch,
    navigated,
    opened,
    scope: scope as unknown as PushServiceWorkerScope,
    showNotification: scope.registration.showNotification,
  };
};

const click = (url: unknown) => ({
  notification: { close: () => {}, data: { url } },
});

describe("pushServiceWorker", () => {
  it("shows the pushed notification with the site icon", async () => {
    const sw = createScope();
    pushServiceWorker(sw.scope, { icon: "/icon-192.png" });

    await sw.dispatch("push", {
      data: {
        json: () => ({
          body: "Thanks!",
          notificationId: 9,
          tag: "core.reply:1",
          title: "Anna replied",
          url: "/topic/1?notification=9",
          v: 1,
        }),
      },
    });

    expect(sw.showNotification).toHaveBeenCalledWith("Anna replied", {
      body: "Thanks!",
      data: { notificationId: 9, url: `${ORIGIN}/topic/1?notification=9` },
      icon: "/icon-192.png",
      tag: "core.reply:1",
    });
  });

  it.each([
    ["an absolute URL on another site", "https://evil.example/phish"],
    ["a protocol-relative URL", "//evil.example/phish"],
    ["a javascript: URL", "javascript:alert(1)"],
    ["no URL", undefined],
  ])("opens the home page for %s", async (_, url) => {
    const sw = createScope();
    pushServiceWorker(sw.scope, {});

    await sw.dispatch("notificationclick", click(url));

    expect(sw.opened).toEqual([`${ORIGIN}/`]);
  });

  it("navigates an open tab of the site instead of opening a new one", async () => {
    const sw = createScope([
      { url: "https://other.example/" },
      { url: `${ORIGIN}/forum` },
    ]);
    pushServiceWorker(sw.scope, {});

    await sw.dispatch("notificationclick", click("/topic/1"));

    expect(sw.navigated).toEqual([`${ORIGIN}/topic/1`]);
    expect(sw.opened).toEqual([]);
  });

  it("serves a script that runs on its own", async () => {
    const sw = createScope();
    const source = buildPushServiceWorkerSource({ icon: "/icon.png" });

    runInNewContext(source, { self: sw.scope, URL });

    expect(source.startsWith('"use strict";')).toBe(true);
    await sw.dispatch("notificationclick", click("/topic/1"));
    expect(sw.opened).toEqual([`${ORIGIN}/topic/1`]);
  });
});
