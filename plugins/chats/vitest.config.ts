import { resolve } from "node:path";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    exclude: configDefaults.exclude,
    passWithNoTests: true,
    // The file name selects the environment.
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "node",
          include: ["src/**/*.test.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "dom",
          environment: "happy-dom",
          include: ["src/**/*.test.tsx"],
          setupFiles: ["./src/tests/setup-dom.ts"],
        },
      },
    ],
  },
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
      // Uncompiled, the universal fetcher takes its server half, which needs a
      // request. Tests stub `fetch` under the browser's.
      "@vitnode/core/tanstack/fetcher": resolve(
        import.meta.dirname,
        "./src/tests/browser-fetcher.ts",
      ),
    },
  },
});
