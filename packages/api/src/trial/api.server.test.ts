import { describe, expect, it, vi } from "vitest";

import type { VitNodeApiConfig } from "@/vitnode.config";

import { isolatedConfig, Visitor } from "./api.server";

const dbProvider = {} as VitNodeApiConfig["dbProvider"];

describe("isolatedConfig", () => {
  const sendEmail = vi.fn<() => Promise<object>>();
  const upload = vi.fn<() => Promise<never>>();
  const config = {
    ai: {},
    authorization: { password: true },
    captcha: {},
    content: { revalidateOrigins: ["https://example.com"] },
    cron: {},
    dbProvider: { real: true },
    email: { adapter: { sendEmail } },
    events: {},
    notifications: { push: {} },
    pageCache: {},
    payments: {},
    plugins: [],
    rateLimiter: { auth: { points: 3 } },
    redis: { url: "redis://localhost" },
    search: {},
    storage: {
      adapter: { delete: upload, getUrl: () => "/a.png", upload },
    },
  } as unknown as VitNodeApiConfig;

  it("leaves out everything that reaches beyond the database", () => {
    const isolated = isolatedConfig(config, { dbProvider, mailbox: new Map() });

    for (const key of [
      "ai",
      "cron",
      "events",
      "pageCache",
      "payments",
      "redis",
      "search",
    ] as const) {
      expect(isolated[key]).toBeUndefined();
    }
    expect(isolated.notifications?.push).toBeUndefined();
    expect(isolated.content?.revalidateOrigins).toEqual([]);
    expect(isolated.dbProvider).toBe(dbProvider);
  });

  it("keeps the rules members are held to", () => {
    const isolated = isolatedConfig(config, { dbProvider, mailbox: new Map() });

    expect(isolated.authorization).toBe(config.authorization);
    expect(isolated.rateLimiter).toBe(config.rateLimiter);
  });

  it("collects emails, and forgets files instead of storing them", async () => {
    const mailbox = new Map<string, string>();
    const { email, storage } = isolatedConfig(config, { dbProvider, mailbox });

    await email?.adapter?.sendEmail({
      text: "Hello",
      to: "a@example.com",
    } as never);

    expect(mailbox.get("a@example.com")).toBe("Hello");
    expect(sendEmail).not.toHaveBeenCalled();
    await expect(
      storage?.adapter?.upload({ key: "a.png" } as never),
    ).resolves.toEqual({ key: "a.png", url: "/a.png" });
    expect(upload).not.toHaveBeenCalled();
  });
});

describe("Visitor", () => {
  it("keeps cookies, and counts only writes", async () => {
    const cookies: (null | string)[] = [];
    const visitor = new Visitor(
      {
        fetch: async request => {
          cookies.push(request.headers.get("cookie"));

          return Promise.resolve(
            Response.json(
              {},
              { headers: { "set-cookie": "session=1; Path=/" }, status: 201 },
            ),
          );
        },
      },
      { address: "198.51.100.1", name: "a" },
    );

    const answer = await visitor.send("POST", "x", { a: 1 });
    await visitor.send("GET", "y");

    expect(answer).toMatchObject({ request: "POST /api/x", status: 201 });
    expect(cookies).toEqual(["", "session=1"]);
    expect(visitor.writes).toBe(1);
  });
});
