import { defineConfig, devices } from "@playwright/test";
import { join } from "node:path";

import { browsersOf } from "./catalog.ts";
import { readRunFile } from "./run-file.ts";

const run = readRunFile();
const PROJECTS = {
  chromium: devices["Desktop Chrome"],
  firefox: devices["Desktop Firefox"],
  mobile: devices["Pixel 7"],
  webkit: devices["Desktop Safari"],
} as const;

/** Tags, not titles: an ID is matched whole and never as part of another. */
const selecting = (ids: readonly string[]): RegExp =>
  ids.length === 0 ? /(?!)/ : new RegExp(`@(?:${ids.join("|")})(?![\\w-])`);

export default defineConfig({
  // Every journey has a site of its own, so any of them can run at once.
  fullyParallel: true,
  forbidOnly: true,
  ...(run.deadline === null
    ? {}
    : { globalTimeout: Math.max(1000, run.deadline - Date.now()) }),
  expect: { timeout: run.dev ? 30_000 : 10_000 },
  outputDir: join(run.output, "playwright"),
  projects: run.browsers.map(name => ({
    grep: selecting(
      run.ids.filter(id =>
        run.cases
          ? run.cases.includes(`${id}/${name}`)
          : name === "chromium" || browsersOf(id, "full").includes(name),
      ),
    ),
    name,
    use: PROJECTS[name],
  })),
  reporter: [
    ["list"],
    [join(__dirname, "reporter.ts")],
    ...(process.env.E2E_BLOB === "1" ? [["blob"] as const] : []),
  ],
  // A journey that only passes the second time is a failure to look into.
  retries: 0,
  testDir: join(__dirname, "journeys"),
  testMatch: "*.journey.ts",
  timeout: run.dev ? 240_000 : 90_000,
  use: {
    actionTimeout: run.dev ? 45_000 : 15_000,
    colorScheme: "light",
    locale: "en-US",
    navigationTimeout: run.dev ? 60_000 : 20_000,
    // Signed-in pages: the fixtures attach one screenshot on failure instead.
    screenshot: "off",
    timezoneId: "UTC",
    trace: process.env.E2E_TRACE === "1" ? "retain-on-failure" : "off",
    video: "off",
  },
});
