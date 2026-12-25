import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

import { createReadme } from "./create-readme.js";

const templatePath = fileURLToPath(
  new URL("../../copy-of-vitnode-app", import.meta.url),
);

it.each([
  ["npm", ["npm i", "npm run dev", "npm run build", "npx vitnode i18n"]],
  ["bun", ["bun i", "bun run dev", "bun run build", "bun run vitnode i18n"]],
  ["pnpm", ["pnpm i", "pnpm dev", "pnpm build", "pnpm vitnode i18n"]],
])("writes commands that %s can run", async (packageManager, commands) => {
  const root = await mkdtemp(join(tmpdir(), "vitnode-readme-"));
  try {
    await createReadme({
      deploy: "cloudflare",
      docker: false,
      mode: "singleApp",
      packageManager,
      root,
      skills: ["agents"],
      templatePath,
    });
    const readme = await readFile(join(root, "README.md"), "utf-8");

    for (const command of commands) expect(readme).toContain(command);
    expect(readme).not.toMatch(/\bnpm (dev|build|vitnode)|\bbun build/);
    expect(readme).not.toContain("{{");
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});
