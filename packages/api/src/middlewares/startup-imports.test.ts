import { join } from "node:path";
import { expect, it } from "vitest";

import { reachedSpecifiers, SRC_ROOT } from "@/tests/import-graph";

const eager = (entry: string) =>
  reachedSpecifiers(join(SRC_ROOT, entry), SRC_ROOT, { dynamic: false });

it("registers rate limits without loading every storage backend", () => {
  const imports = eager("middlewares/rate-limiter.middleware.ts");
  expect(imports).not.toContain("rate-limiter-flexible");
  expect(imports).toContain("rate-limiter-flexible/lib/RateLimiterRedis.js");
});

it("keeps the OTP library off the session and route registration paths", () => {
  for (const entry of [
    "models/mfa.ts",
    "modules/users/mfa/routes/setup.route.ts",
    "modules/users/mfa/routes/enable.route.ts",
    "modules/users/mfa/routes/change.route.ts",
  ]) {
    expect(eager(entry)).not.toContain("otpauth");
  }
});

it("loads the bcrypt library only to check an imported hash", () => {
  expect(eager("models/password.ts")).not.toContain("bcryptjs");
});
