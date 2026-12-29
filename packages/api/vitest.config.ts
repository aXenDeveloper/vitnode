import { resolve } from "node:path";
import { configDefaults, defineConfig } from "vitest/config";

const EXCLUDE = [
  ...configDefaults.exclude,
  "**/build/**",
  "**/.turbo/**",
  "**/coverage/**",
  "**/src/tests/**",
  "**/src/emails/**",
  "**/config/**",
  "**/*.config.*",
  "**/*.d.ts",
];

// Node tests share one module graph per worker (`isolate: false`), which skips
// re-evaluating the same server modules for every file. These files assert on
// process-wide state ("nothing registered yet"), so they keep a fresh graph.
const ISOLATED = [
  "src/blocks/registry.test.ts",
  "src/blocks/validate.test.ts",
  "src/cloudflare/hub.test.ts",
  "src/content/server/historical-effects.test.ts",
  "src/content/server/historical-maintenance.test.ts",
  "src/content/server/refresh/instances.test.ts",
  "src/content/server/refresh/publish.test.ts",
  "src/content/server/refresh/server.test.ts",
  "src/server-context.test.ts",
  "src/ws/crossws.server.test.ts",
  "src/ws/pubsub-lifetime.test.ts",
  "src/ws/realtime-readiness.test.ts",
  "src/ws/session-gate.test.ts",
];

// Real builds, watchers and child processes. `bun run test` still runs them;
// `bun run test:unit` skips them for a fast local loop.
const INTEGRATION = [
  "scripts/cli/builder/api-build.test.ts",
  "scripts/cli/builder/package-build.test.ts",
  "scripts/cli/builder/scripts-build.test.ts",
  "scripts/cli/commands/generate-compile.test.ts",
  "scripts/cli/commands/plugin.test.ts",
  "scripts/cli/commands/start.test.ts",
  "scripts/cli/dev/package-watch.test.ts",
  "scripts/cli/skills/scaffold.test.ts",
  "scripts/watch-plugin-manifest.test.ts",
];

export default defineConfig({
  test: {
    globals: true,
    pool: "threads",
    exclude: EXCLUDE,
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      exclude: [...EXCLUDE, "**/scripts/**"],
    },
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "node",
          isolate: false,
          include: ["{src,scripts}/**/*.test.ts"],
          exclude: [...EXCLUDE, ...ISOLATED, ...INTEGRATION],
        },
      },
      {
        extends: true,
        test: {
          name: "isolated",
          environment: "node",
          include: ISOLATED,
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          environment: "node",
          include: INTEGRATION,
        },
      },
    ],
  },
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
});
