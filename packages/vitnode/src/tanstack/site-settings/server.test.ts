import type { PublicSiteSettings } from "@vitnode/api/lib/site-settings";

import { notifySiteSettingsChanged } from "@vitnode/api/lib/site-settings-signal";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createSiteManifestHandler } from "./server";

const config = {
  metadata: { shortTitle: "Cfg", title: "Config title" },
  webApp: { themeColor: "#fafafa" },
};

const setup = (fetchSettings: () => Promise<PublicSiteSettings>) => {
  const render = vi.fn(async () => await Promise.resolve(new Response("page")));
  let now = 0;
  const handler = createSiteManifestHandler(
    render,
    { config },
    {
      fetchSettings,
      now: () => now,
    },
  );
  const request = async (init: RequestInit & { path?: string } = {}) =>
    await handler(
      new Request(
        `https://forum.test${init.path ?? "/site.webmanifest"}`,
        init,
      ),
    );

  return {
    advance: (ms: number) => {
      now += ms;
    },
    render,
    request,
  };
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createSiteManifestHandler", () => {
  it("serves the manifest with the saved settings, revalidated by ETag", async () => {
    const { request } = setup(
      async () => await Promise.resolve({ siteName: "Saved", version: "3" }),
    );

    const response = await request();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(
      "application/manifest+json",
    );
    expect(response.headers.get("cache-control")).toBe("no-cache");
    expect(body).toMatchObject({
      name: "Saved",
      short_name: "Cfg",
      theme_color: "#fafafa",
    });

    const etag = response.headers.get("etag") ?? "";
    expect(etag).toMatch(/^"[\da-f]{32}"$/);
    const revalidated = await request({ headers: { "if-none-match": etag } });
    expect(revalidated.status).toBe(304);
    expect(await revalidated.text()).toBe("");
  });

  it("answers HEAD with the same headers and no body", async () => {
    const { request } = setup(
      async () => await Promise.resolve({ version: "0" }),
    );
    const get = await request();
    const head = await request({ method: "HEAD" });

    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
    expect(head.headers.get("etag")).toBe(get.headers.get("etag"));
    expect(head.headers.get("content-length")).toBe(
      get.headers.get("content-length"),
    );
  });

  it("falls back to the config, uncached, when the API cannot answer", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { request } = setup(
      async () => await Promise.reject(new Error("down")),
    );

    const response = await request();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ name: "Config title" });
  });

  it("passes every other request through, including locale-prefixed paths", async () => {
    const { render, request } = setup(
      async () => await Promise.resolve({ version: "0" }),
    );

    expect(await (await request({ path: "/pl/site.webmanifest" })).text()).toBe(
      "page",
    );
    expect(await (await request({ method: "POST" })).text()).toBe("page");
    expect(render).toHaveBeenCalledTimes(2);
  });

  it("reuses a snapshot until a save drops it", async () => {
    let siteName = "First";
    const fetchSettings = vi.fn(
      async () => await Promise.resolve({ siteName, version: "1" }),
    );
    const { request } = setup(fetchSettings);

    await request();
    await request();
    expect(fetchSettings).toHaveBeenCalledTimes(1);

    siteName = "Second";
    notifySiteSettingsChanged();
    expect(await (await request()).json()).toMatchObject({ name: "Second" });
    expect(fetchSettings).toHaveBeenCalledTimes(2);
  });

  it("refreshes a snapshot after its bounded window", async () => {
    const fetchSettings = vi.fn(
      async () => await Promise.resolve({ version: "1" }),
    );
    const { advance, request } = setup(fetchSettings);

    await request();
    advance(15_001);
    await request();

    expect(fetchSettings).toHaveBeenCalledTimes(2);
  });
});
