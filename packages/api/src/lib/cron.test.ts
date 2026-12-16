import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  stubServiceSecretEnv,
  TEST_SERVICE_KEYS,
} from "@/tests/service-secrets";

import { handleCronJobs } from "./cron";

describe("handleCronJobs", () => {
  let consoleError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.stubEnv("VITNODE_API_URL", "http://localhost:8000");
    vi.stubEnv("NODE_ENV", "production");
    stubServiceSecretEnv({ VITNODE_CRON_SECRET: TEST_SERVICE_KEYS.cron });
    consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    consoleError.mockRestore();
  });

  it("posts the tick to the API with the cron key only", async () => {
    const fetchMock = vi.fn(async () =>
      Promise.resolve(new Response("ok", { status: 200 })),
    );
    vi.stubGlobal("fetch", fetchMock);

    await handleCronJobs();

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/@vitnode/core/cron",
      expect.objectContaining({
        headers: expect.objectContaining({
          authorization: `Bearer ${TEST_SERVICE_KEYS.cron}`,
        }),
        method: "POST",
        redirect: "manual",
      }),
    );
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("reports a rejected tick by status, without the response body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Promise.resolve(new Response("upstream body text", { status: 403 })),
      ),
    );

    await handleCronJobs();

    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("403"));
    expect(consoleError).not.toHaveBeenCalledWith(
      expect.stringContaining("upstream body text"),
    );
  });

  it.each([
    ["no key at all", {}],
    [
      "only another purpose's key",
      { VITNODE_INTERNAL_API_SECRET: TEST_SERVICE_KEYS.internal },
    ],
    ["an invalid cron key", { VITNODE_CRON_SECRET: "too-short" }],
  ])("sends nothing with %s", async (_, env) => {
    stubServiceSecretEnv(env);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await handleCronJobs();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports an unreachable API without throwing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Promise.reject(new Error("connect ECONNREFUSED 127.0.0.1:8000")),
      ),
    );

    await expect(handleCronJobs()).resolves.toBeUndefined();
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining("ECONNREFUSED"),
    );
  });
});
