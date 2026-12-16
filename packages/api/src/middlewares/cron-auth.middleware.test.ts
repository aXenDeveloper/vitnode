import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  INSECURE_CRON_SECRETS,
  INSECURE_DEFAULT_CRON_SECRET,
} from "@/lib/config";
import {
  stubServiceSecretEnv,
  TEST_SERVICE_KEYS,
} from "@/tests/service-secrets";

import { cronAuthMiddleware } from "./cron-auth.middleware";

const KEYS = TEST_SERVICE_KEYS;

const post = async (authorization?: string): Promise<Response> => {
  const app = new Hono();
  app.use("*", cronAuthMiddleware());
  app.post("/", c => c.text("ran"));

  return await app.request("/", {
    method: "POST",
    headers: authorization === undefined ? {} : { authorization },
  });
};

describe("cronAuthMiddleware", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("dedicated keys", () => {
    beforeEach(() => {
      stubServiceSecretEnv({
        VITNODE_CRON_SECRET: KEYS.cron,
        VITNODE_INTERNAL_API_SECRET: KEYS.internal,
        VITNODE_REVALIDATION_SECRET: KEYS.revalidation,
      });
    });

    it("runs the job for the cron key", async () => {
      expect((await post(`Bearer ${KEYS.cron}`)).status).toBe(200);
    });

    it.each([
      ["the revalidation key", KEYS.revalidation],
      ["the forwarding key", KEYS.internal],
      ["a wrong key", "wrong"],
    ])("refuses %s", async (_, key) => {
      expect((await post(`Bearer ${key}`)).status).toBe(403);
    });

    it("refuses a missing authorization header", async () => {
      expect((await post()).status).toBe(403);
    });

    it("gives the caller the same answer whatever the reason", async () => {
      const wrong = await (await post("Bearer wrong")).text();
      stubServiceSecretEnv({ VITNODE_REVALIDATION_SECRET: KEYS.revalidation });
      const disabled = await (await post(`Bearer ${KEYS.cron}`)).text();

      expect(disabled).toBe(wrong);
      expect(disabled).not.toContain("SECRET");
    });
  });

  describe("rotation", () => {
    const UNTIL = "2030-01-01T00:00:00Z";

    beforeEach(() => {
      vi.useFakeTimers();
      stubServiceSecretEnv({
        VITNODE_CRON_SECRET: KEYS.cronNext,
        VITNODE_CRON_SECRET_PREVIOUS: KEYS.cron,
        VITNODE_CRON_SECRET_PREVIOUS_UNTIL: UNTIL,
      });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("accepts both keys one millisecond before the deadline", async () => {
      vi.setSystemTime(Date.parse(UNTIL) - 1);

      expect((await post(`Bearer ${KEYS.cronNext}`)).status).toBe(200);
      expect((await post(`Bearer ${KEYS.cron}`)).status).toBe(200);
    });

    it("refuses the previous key at the deadline", async () => {
      vi.setSystemTime(Date.parse(UNTIL));

      expect((await post(`Bearer ${KEYS.cron}`)).status).toBe(403);
      expect((await post(`Bearer ${KEYS.cronNext}`)).status).toBe(200);
    });
  });

  describe("the legacy shared secret", () => {
    it("still authenticates while no new variable is set", async () => {
      stubServiceSecretEnv({ CRON_SECRET: "a legacy value of any shape" });

      expect((await post("Bearer a legacy value of any shape")).status).toBe(
        200,
      );
    });

    it("is ignored once any new variable is present", async () => {
      stubServiceSecretEnv({
        CRON_SECRET: "a-legacy-value",
        VITNODE_REVALIDATION_SECRET: KEYS.revalidation,
      });

      expect((await post("Bearer a-legacy-value")).status).toBe(403);
    });

    it("refuses the built-in default in production", async () => {
      // The regression this guards: an install that never set a key would run
      // every registered cron job for anyone who read the source.
      stubServiceSecretEnv({});

      expect(
        (await post(`Bearer ${INSECURE_DEFAULT_CRON_SECRET}`)).status,
      ).toBe(403);
    });

    it.each([...INSECURE_CRON_SECRETS])(
      "refuses the published placeholder %s in production",
      async secret => {
        stubServiceSecretEnv({ CRON_SECRET: secret });

        expect((await post(`Bearer ${secret}`)).status).toBe(403);
      },
    );

    it("still works on the default in development", async () => {
      vi.stubEnv("NODE_ENV", "development");
      stubServiceSecretEnv({});

      expect(
        (await post(`Bearer ${INSECURE_DEFAULT_CRON_SECRET}`)).status,
      ).toBe(200);
    });
  });

  describe("header parsing", () => {
    it("does not accept `Bearer` appearing mid-header", async () => {
      // `authHeader.replace("Bearer ", "")` used to strip the first occurrence
      // wherever it sat, so this parsed as the secret.
      stubServiceSecretEnv({ VITNODE_CRON_SECRET: KEYS.cron });

      expect((await post(`Basic Bearer ${KEYS.cron}`)).status).toBe(403);
    });

    it("does not mangle a legacy secret containing the scheme name", async () => {
      stubServiceSecretEnv({ CRON_SECRET: "a Bearer b" });

      expect((await post("Bearer a Bearer b")).status).toBe(200);
    });
  });
});
