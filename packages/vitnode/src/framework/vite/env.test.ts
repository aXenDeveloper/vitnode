import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { vitNodeEnv } from "./env";

const ENV_FILE = [
  "VITNODE_API_URL=https://api.example.test",
  "VITNODE_WEB_URL=https://web.example.test",
  "VITNODE_UNLISTED=also-public-by-name",
  "POSTGRES_URL=postgresql://root:hunter2@db.internal:5432/vitnode",
  "CRON_SECRET=super-secret",
  "REDIS_PASSWORD=another-secret",
].join("\n");

const TOUCHED = [
  "CRON_SECRET",
  "VITNODE_API_URL",
  "VITNODE_EMBEDDED_WEBSOCKET",
  "VITNODE_EXTRA",
  "VITNODE_UNLISTED",
  "VITNODE_WEB_URL",
  "POSTGRES_URL",
  "REDIS_PASSWORD",
];

/** Calls the plugin's `config` hook the way Vite calls it. */
const runConfig = (
  root: string,
  options?: Parameters<typeof vitNodeEnv>[0],
) => {
  const { config } = vitNodeEnv(options);
  if (typeof config !== "function") throw new Error("expected a config hook");

  return config.call(
    // The hook only reads `root` and only returns config, so the plugin context
    // Vite would pass is not involved.
    undefined,
    { root },
    { command: "build", mode: "production" },
  );
};

const clientDefine = (
  result: Awaited<ReturnType<typeof runConfig>>,
): Record<string, string> =>
  (result?.environments?.client?.define ?? {}) as Record<string, string>;

describe("vitNodeEnv", () => {
  let root: string;
  const saved = new Map<string, string | undefined>();

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "vitnode-env-"));
    writeFileSync(join(root, ".env"), ENV_FILE);
    for (const key of TOUCHED) {
      saved.set(key, process.env[key]);
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    saved.clear();
  });

  it("loads the whole .env into process.env for the server", async () => {
    await runConfig(root);

    // Including the values only a mounted VitNode API needs - it runs in this
    // process.
    expect(process.env.POSTGRES_URL).toBe(
      "postgresql://root:hunter2@db.internal:5432/vitnode",
    );
    expect(process.env.VITNODE_API_URL).toBe("https://api.example.test");
  });

  it("lets a real environment variable win over the .env file", async () => {
    process.env.VITNODE_API_URL = "https://from-the-platform.test";

    await runConfig(root);

    expect(process.env.VITNODE_API_URL).toBe("https://from-the-platform.test");
  });

  it("inlines the API and web URLs into the client bundle", async () => {
    expect(clientDefine(await runConfig(root))).toStrictEqual({
      "process.env.VITNODE_API_URL": '"https://api.example.test"',
      "process.env.VITNODE_EMBEDDED_WEBSOCKET": "undefined",
      "process.env.VITNODE_WEB_URL": '"https://web.example.test"',
    });
  });

  it("tells the browser an app with webSocket serves its own socket", async () => {
    const define = clientDefine(await runConfig(root, { webSocket: true }));

    expect(define["process.env.VITNODE_EMBEDDED_WEBSOCKET"]).toBe('"true"');
  });

  it("publishes nothing to the client beyond the listed keys", async () => {
    // A secret that reached a browser bundle cannot be recalled by rotating a
    // build.
    const define = clientDefine(await runConfig(root));

    for (const secret of ["POSTGRES_URL", "CRON_SECRET", "REDIS_PASSWORD"]) {
      expect(define).not.toHaveProperty(`process.env.${secret}`);
    }
    expect(define).not.toHaveProperty("process.env.VITNODE_UNLISTED");
    expect(JSON.stringify(define)).not.toContain("hunter2");
  });

  it("leaves the server bundle reading the live environment", async () => {
    // `CONFIG`'s lazy getters keep reading `process.env` at request time, so a
    // host can point a built server at a different API.
    const result = await runConfig(root);

    expect(result?.define).toBeUndefined();
    expect(result?.environments?.ssr).toBeUndefined();
  });

  it("replaces an unset key with undefined rather than leaving the read in", async () => {
    writeFileSync(join(root, ".env"), "POSTGRES_URL=postgresql://only/this");

    // Left in place, `process.env.VITNODE_API_URL` throws in a browser
    // instead of falling through to the default the core config has for it.
    expect(clientDefine(await runConfig(root))).toStrictEqual({
      "process.env.VITNODE_API_URL": "undefined",
      "process.env.VITNODE_EMBEDDED_WEBSOCKET": "undefined",
      "process.env.VITNODE_WEB_URL": "undefined",
    });
  });

  describe("clientEnv", () => {
    it("publishes an application's own key alongside the package's", async () => {
      writeFileSync(
        join(root, ".env"),
        `${ENV_FILE}\nVITNODE_EXTRA=from-the-app`,
      );

      expect(
        clientDefine(await runConfig(root, { clientEnv: ["VITNODE_EXTRA"] })),
      ).toStrictEqual({
        "process.env.VITNODE_API_URL": '"https://api.example.test"',
        "process.env.VITNODE_EMBEDDED_WEBSOCKET": "undefined",
        "process.env.VITNODE_EXTRA": '"from-the-app"',
        "process.env.VITNODE_WEB_URL": '"https://web.example.test"',
      });
    });

    it("defines an unset one too, so the read is still replaced", async () => {
      const define = clientDefine(
        await runConfig(root, { clientEnv: ["VITNODE_EXTRA"] }),
      );

      expect(define["process.env.VITNODE_EXTRA"]).toBe("undefined");
    });

    it("does not let an app publish a secret by naming it", async () => {
      // Naming `CRON_SECRET` here would publish it, which is why this is an
      // explicit argument at a reviewed call site and not a prefix rule.
      const define = clientDefine(await runConfig(root, { clientEnv: [] }));

      expect(Object.keys(define)).toStrictEqual([
        "process.env.VITNODE_API_URL",
        "process.env.VITNODE_WEB_URL",
        "process.env.VITNODE_EMBEDDED_WEBSOCKET",
      ]);
    });

    it("de-duplicates a key the package already publishes", async () => {
      const define = clientDefine(
        await runConfig(root, { clientEnv: ["VITNODE_API_URL"] }),
      );

      expect(Object.keys(define)).toStrictEqual([
        "process.env.VITNODE_API_URL",
        "process.env.VITNODE_WEB_URL",
        "process.env.VITNODE_EMBEDDED_WEBSOCKET",
      ]);
    });
  });
});
