import { describe, expect, it } from "vitest";

import { databaseUrlOf, envVariables, mergeEnv } from "./create-env.js";

const context = { cronSecret: "random", env: {} };
const databaseUrl = "postgresql://me:pw@localhost:5432/crumb";

describe("envVariables", () => {
  it("gives a single app one .env, with Redis only for Docker", () => {
    const app = { databaseUrl, mode: "singleApp", port: 4300 } as const;

    expect(envVariables(app, context)).toEqual({
      ".": {
        CRON_SECRET: "random",
        PORT: "4300",
        POSTGRES_URL: databaseUrl,
        VITNODE_WEB_URL: "http://localhost:4300",
      },
    });
    expect(
      envVariables({ ...app, docker: true, monorepo: true }, context),
    ).toMatchObject({ "apps/web": { REDIS_URL: "redis://localhost:6379" } });
  });

  it("gives a split app two ports and one shared secret", () => {
    const { "apps/api": api, "apps/web": web } = envVariables(
      { mode: "apiMonorepo", port: 8000 },
      context,
    );

    expect(api).toMatchObject({ CRON_SECRET: "random", PORT: "8001" });
    expect(web).toEqual({
      CRON_SECRET: "random",
      PORT: "8000",
      VITNODE_API_URL: "http://localhost:8001",
      VITNODE_WEB_URL: "http://localhost:8000",
    });
  });
});

describe("databaseUrlOf", () => {
  it("prefers the flag, then the shell, and skips other databases", () => {
    const env = { DATABASE_URL: "postgres://shell/db", POSTGRES_URL: "" };

    expect(databaseUrlOf({ databaseUrl }, env)).toBe(databaseUrl);
    expect(databaseUrlOf({}, env)).toBe("postgres://shell/db");
    expect(
      databaseUrlOf({}, { DATABASE_URL: "mysql://shell/db" }),
    ).toBeUndefined();
  });
});

describe("mergeEnv", () => {
  it("adds only what an existing .env does not set", () => {
    expect(
      mergeEnv("API_KEY=1\nPORT=9000", { PORT: "3000", SECRET: "a#b" }),
    ).toBe("API_KEY=1\nPORT=9000\nSECRET='a#b'\n");
  });
});
