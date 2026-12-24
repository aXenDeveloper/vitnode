import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { defineConfig } from "tsdown";

// `dist/index.*` -> the package root: its `exports` hide `package.json`.
const reactEmail = dirname(
  dirname(createRequire(import.meta.url).resolve("react-email")),
);

/**
 * Replaces the built `emails/components` with a copy that has react-email's
 * components inside. Its npm package also brings a CLI and a preview server
 * (esbuild, socket.io, Babel), which an app would install only to send emails.
 *
 * Runs after `vitnode build`, which leaves every import external.
 */
export default defineConfig({
  banner: `/*! react-email\n${readFileSync(join(reactEmail, "license.md"), "utf8").trim()}\n*/`,
  clean: false,
  deps: {
    alwaysBundle: [/^react-email$/],
    neverBundle: ["css-tree", "react", "tailwindcss"],
    onlyBundle: ["react-email"],
  },
  dts: true,
  entry: ["src/emails/components.ts"],
  fixedExtension: false,
  format: "esm",
  outDir: "dist/src/emails",
  platform: "node",
  target: "esnext",
});
