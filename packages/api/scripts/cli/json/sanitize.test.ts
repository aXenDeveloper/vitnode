import { describe, expect, it } from "vitest";

import { createSanitizer } from "./sanitize";

const { deep, text } = createSanitizer({
  env: {
    CRON_SECRET: "cron-value-1234",
    NODE_ENV: "development",
    PORT: "3000",
    STRIPE_KEY: "short",
  },
  home: "/home/ada",
  roots: ["/home/ada/shop"],
});

describe("createSanitizer", () => {
  it.each([
    ["postgresql://root:pa55@db.internal:5432/app failed", "[redacted-url]"],
    ["postgres://db.internal/app failed", "[redacted-url]"],
    ["git+https://ada:ghp_x@github.com/acme/x.git", "[redacted-url]"],
    ["https://cdn.acme.io/a.json?sig=abc123", "https://cdn.acme.io/a.json"],
    ["Authorization: Bearer abcdef123456", "Authorization: [redacted]"],
    ["used Bearer abcdef123456.xyz", "used Bearer [redacted]"],
    ["password=hunter22 host", "password=[redacted] host"],
    ['{"apiKey":"abc"}', '{"apiKey":[redacted]}'],
    ["value cron-value-1234", "value [redacted:CRON_SECRET]"],
    ["connect ECONNREFUSED 10.0.0.4:5432", "connect ECONNREFUSED [redacted]"],
  ])("redacts %s", (input, expected) => {
    expect(text(input)).toContain(expected);
    expect(text(input)).not.toMatch(
      /pa55|ghp_x|db\.internal|sig=|abcdef|hunter22|10\.0\.0\.4|cron-value/,
    );
  });

  it.each([
    ["/home/ada/shop/apps/web/src/a.ts:3", "apps/web/src/a.ts:3"],
    ["in /home/ada/shop", "in ."],
    ["file:///home/ada/shop/x.js", "x.js"],
    ["/home/ada/shop-two/x.js", "~/shop-two/x.js"],
    ["/Users/grace/other/x.js", "~/other/x.js"],
  ])("shortens %s", (input, expected) => {
    expect(text(input)).toBe(expected);
  });

  it("leaves ordinary text alone, short and non-secret variables included", () => {
    const message =
      'package.json "exports" must map "./*". Port 3000 in development, short.';

    expect(text(message)).toBe(message);
  });

  it("walks nested results without touching other types", () => {
    expect(
      deep({ a: [{ b: "/home/ada/shop/x", c: 1 }], d: null, e: true }),
    ).toEqual({ a: [{ b: "x", c: 1 }], d: null, e: true });
  });
});
