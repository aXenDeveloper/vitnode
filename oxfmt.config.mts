import vitnode from "@vitnode/config/oxfmt";
import { defineConfig } from "oxfmt";

export default defineConfig({
  ...vitnode,
  ignorePatterns: [
    "**/node_modules",
    "**/dist",
    "**/.output",
    "**/.nitro",
    "**/.tanstack",
    "**/.vercel",
    "**/.turbo",
    "**/.next",
    "**/*.gen.ts",
    "**/*.gen.d.ts",
    ".agents/skills/typography-details/scripts/**",
    "bun.lock",
    "packages/create-vitnode-app/copy-of-vitnode-app",
    "packages/vitnode/test-fixtures",
    "**/wrangler.jsonc",
  ],
});
