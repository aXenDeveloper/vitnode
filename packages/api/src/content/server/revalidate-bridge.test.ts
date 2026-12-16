import type { Context } from "hono";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ContentRevalidationRequest } from "./revalidate-bridge";

import { INSECURE_DEFAULT_CRON_SECRET } from "../../lib/config";
import {
  stubServiceSecretEnv,
  TEST_SERVICE_KEYS,
} from "../../tests/service-secrets";

const SECRET = TEST_SERVICE_KEYS.revalidation;
const INPUT: ContentRevalidationRequest = {
  contentTypeId: "blog.post",
  id: 1,
  isPublic: true,
  mode: "immediate",
  slugs: ["hello"],
  wasPublic: false,
};

const harness = ({
  env = {
    VITNODE_CRON_SECRET: TEST_SERVICE_KEYS.cron,
    VITNODE_INTERNAL_API_SECRET: TEST_SERVICE_KEYS.internal,
    VITNODE_REVALIDATION_SECRET: SECRET,
  },
  origins,
  respond = () => new Response(null, { status: 200 }),
}: {
  env?: Record<string, string | undefined>;
  origins: string[];
  respond?: () => Response;
}) => {
  stubServiceSecretEnv(env);
  const fetch = vi.fn(
    async (_url: string, _init: RequestInit) =>
      await Promise.resolve(respond()),
  );
  vi.stubGlobal("fetch", fetch);

  const log = {
    error: vi.fn().mockResolvedValue(undefined),
    warn: vi.fn().mockResolvedValue(undefined),
  };
  const store: Record<string, unknown> = {
    core: { contentRevalidateOrigins: origins },
    log,
  };
  const c = { get: (key: string) => store[key] } as unknown as Context;

  return { c, fetch, log };
};

const load = async () => await import("./revalidate-bridge");

describe("dispatchContentRevalidation", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "production");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("posts only the revalidation key and a timestamp to every https origin", async () => {
    const { dispatchContentRevalidation, CONTENT_REVALIDATE_PATH } =
      await load();
    const { c, fetch } = harness({
      origins: ["https://www.example.com", "https://mirror.example.com"],
    });

    await expect(dispatchContentRevalidation(c, INPUT)).resolves.toEqual({
      attempted: 2,
      delivered: 2,
    });

    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      `https://www.example.com${CONTENT_REVALIDATE_PATH}`,
      `https://mirror.example.com${CONTENT_REVALIDATE_PATH}`,
    ]);
    const init = fetch.mock.calls[0][1];
    const headers = init.headers as Record<string, string>;
    expect(headers.authorization).toBe(`Bearer ${SECRET}`);
    expect(Number(headers["x-vitnode-timestamp"])).toBeGreaterThan(0);
    expect(init.redirect).toBe("manual");
  });

  it.each([
    ["no revalidation key", { VITNODE_CRON_SECRET: TEST_SERVICE_KEYS.cron }],
    ["an empty key", { VITNODE_REVALIDATION_SECRET: "" }],
    ["a placeholder", { VITNODE_REVALIDATION_SECRET: "changeme" }],
    [
      "a key reused by cron",
      {
        VITNODE_CRON_SECRET: SECRET,
        VITNODE_REVALIDATION_SECRET: SECRET,
      },
    ],
    [
      "only the legacy default, in production",
      { CRON_SECRET: INSECURE_DEFAULT_CRON_SECRET },
    ],
    [
      "a legacy value next to a new variable",
      {
        CRON_SECRET: "legacy-value",
        VITNODE_CRON_SECRET: TEST_SERVICE_KEYS.cron,
      },
    ],
  ])("sends nothing and reports no delivery with %s", async (_, env) => {
    const { dispatchContentRevalidation } = await load();
    const { c, fetch, log } = harness({
      env,
      origins: ["https://www.example.com"],
    });

    await expect(dispatchContentRevalidation(c, INPUT)).resolves.toEqual({
      attempted: 1,
      delivered: 0,
    });
    expect(fetch).not.toHaveBeenCalled();
    expect(log.warn).toHaveBeenCalledWith(
      expect.stringContaining("VITNODE_REVALIDATION_SECRET"),
    );
  });

  it("sends the shared legacy value while no new variable is set", async () => {
    const { dispatchContentRevalidation } = await load();
    const { c, fetch } = harness({
      env: { CRON_SECRET: "legacy-value" },
      origins: ["https://www.example.com"],
    });

    await dispatchContentRevalidation(c, INPUT);

    const headers = fetch.mock.calls[0][1].headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer legacy-value");
  });

  it("warns about a missing key only once", async () => {
    const { dispatchContentRevalidation } = await load();
    const { c, log } = harness({
      env: {},
      origins: ["https://www.example.com"],
    });

    await dispatchContentRevalidation(c, INPUT);
    await dispatchContentRevalidation(c, INPUT);

    expect(log.warn).toHaveBeenCalledTimes(1);
  });

  it("does not follow or retry a redirect", async () => {
    const { dispatchContentRevalidation } = await load();
    const { c, fetch, log } = harness({
      origins: ["https://www.example.com"],
      respond: () =>
        new Response(null, {
          headers: { location: "https://elsewhere.example.net/" },
          status: 302,
        }),
    });

    await expect(dispatchContentRevalidation(c, INPUT)).resolves.toEqual({
      attempted: 1,
      delivered: 0,
    });
    expect(fetch).toHaveBeenCalledOnce();
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining("redirect"));
  });

  it("reports an unreachable origin without throwing", async () => {
    vi.useFakeTimers();
    try {
      const { dispatchContentRevalidation } = await load();
      const { c, fetch, log } = harness({
        origins: ["https://www.example.com"],
      });
      fetch.mockRejectedValue(new Error("connect ECONNREFUSED"));

      const result = dispatchContentRevalidation(c, INPUT);
      await vi.runAllTimersAsync();

      await expect(result).resolves.toEqual({ attempted: 1, delivered: 0 });
      expect(log.error).toHaveBeenCalledWith(
        expect.stringContaining("could not be reached"),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("still sends the default secret in development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const { dispatchContentRevalidation } = await load();
    const { c, fetch } = harness({
      env: {},
      origins: ["http://web:3000"],
    });

    await expect(dispatchContentRevalidation(c, INPUT)).resolves.toEqual({
      attempted: 1,
      delivered: 1,
    });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("refuses a plain http origin and keeps notifying the others", async () => {
    const { dispatchContentRevalidation } = await load();
    const { c, fetch, log } = harness({
      origins: ["http://www.example.com", "https://mirror.example.com"],
    });

    await expect(dispatchContentRevalidation(c, INPUT)).resolves.toEqual({
      attempted: 2,
      delivered: 1,
    });
    expect(fetch.mock.calls.map(([url]) => new URL(url).origin)).toEqual([
      "https://mirror.example.com",
    ]);
    expect(log.warn).toHaveBeenCalledWith(
      expect.stringContaining("http://www.example.com"),
    );
  });

  it.each(["http://localhost:3000", "http://127.0.0.1:3000"])(
    "allows the loopback origin %s over http",
    async origin => {
      const { dispatchContentRevalidation } = await load();
      const { c, fetch } = harness({ origins: [origin] });

      await expect(dispatchContentRevalidation(c, INPUT)).resolves.toEqual({
        attempted: 1,
        delivered: 1,
      });
      expect(fetch).toHaveBeenCalledOnce();
    },
  );

  it("refuses an origin that is not a URL", async () => {
    const { dispatchContentRevalidation } = await load();
    const { c, fetch } = harness({ origins: ["www.example.com"] });

    await expect(dispatchContentRevalidation(c, INPUT)).resolves.toEqual({
      attempted: 1,
      delivered: 0,
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});
