import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handleCronJobs } from "./cron";

describe("handleCronJobs", () => {
  let consoleError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.stubEnv("VITNODE_API_URL", "http://localhost:8000");
    vi.stubEnv("CRON_SECRET", "a-real-secret");
    consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    consoleError.mockRestore();
  });

  it("posts the tick to the API with the cron secret", async () => {
    const fetchMock = vi.fn(async () =>
      Promise.resolve(new Response("ok", { status: 200 })),
    );
    vi.stubGlobal("fetch", fetchMock);

    await handleCronJobs();

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/@vitnode/core/cron",
      expect.objectContaining({
        headers: expect.objectContaining({
          authorization: "Bearer a-real-secret",
        }),
        method: "POST",
      }),
    );
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("keeps Single App ticks on loopback when web links use a public host", async () => {
    vi.stubEnv("VITNODE_API_URL", undefined);
    vi.stubEnv("VITNODE_WEB_URL", "https://community.example");
    vi.stubEnv("PORT", undefined);
    const tick = vi.fn().mockResolvedValue(new Response("ok"));
    vi.stubGlobal("fetch", tick);
    await handleCronJobs();
    expect(tick).toHaveBeenCalledWith(
      "http://localhost:3000/api/@vitnode/core/cron",
      expect.anything(),
    );
  });

  it.each([
    { apiUrl: undefined, expected: "http://localhost:4310", port: "4310" },
    { apiUrl: undefined, expected: "http://localhost:3000", port: "" },
    {
      apiUrl: "http://localhost:8000",
      expected: "http://localhost:8000",
      port: "4310",
    },
  ])(
    'ticks $expected for PORT="$port" and VITNODE_API_URL=$apiUrl',
    async ({ apiUrl, expected, port }) => {
      vi.stubEnv("VITNODE_API_URL", apiUrl);
      vi.stubEnv("VITNODE_WEB_URL", "https://community.example");
      vi.stubEnv("PORT", port);
      const tick = vi.fn().mockResolvedValue(new Response("ok"));
      vi.stubGlobal("fetch", tick);

      await handleCronJobs();

      expect(tick).toHaveBeenCalledWith(
        `${expected}/api/@vitnode/core/cron`,
        expect.anything(),
      );
    },
  );

  it("reports a tick the API rejects instead of dropping it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Promise.resolve(
          new Response("CRON_SECRET is still the built-in default", {
            status: 403,
          }),
        ),
      ),
    );

    await handleCronJobs();

    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining("403 CRON_SECRET is still the built-in default"),
    );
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
