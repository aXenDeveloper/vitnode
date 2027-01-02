import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { AgentsOptions } from "./agents-md.js";

import { createAgentsFiles, guideText } from "./agents-md.js";
import { nextSteps } from "./next-steps.js";

const templatePath = fileURLToPath(
  new URL("../../copy-of-vitnode-app", import.meta.url),
);
const single: AgentsOptions = {
  deploy: "node",
  mode: "singleApp",
  oxlint: false,
  packageManager: "bun",
  plugins: [],
  port: 4300,
  skills: ["agents", "claude"],
};

let root = "";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "vitnode-agents-"));
});

afterEach(() => {
  rmSync(root, { force: true, recursive: true });
});

const write = async (options: AgentsOptions) => {
  await createAgentsFiles({ ...options, root, templatePath });

  return readFileSync(join(root, "AGENTS.md"), "utf-8");
};

describe("createAgentsFiles", () => {
  it.each<[string, Partial<AgentsOptions>, string]>([
    ["a single app", {}, "`./start.sh` serves http://localhost:4300:"],
    [
      "a workspace",
      { monorepo: true, packageManager: "npm" },
      "npm create vitnode-app",
    ],
    [
      "a split app",
      { mode: "apiMonorepo", monorepo: true },
      "`bun run build`, then `bun run start`, serves",
    ],
    [
      "a Bun API",
      { deploy: "bun", mode: "onlyApi" },
      "`bun run start` serves http://localhost:4300:",
    ],
    [
      "a Worker",
      { deploy: "cloudflare", packageManager: "pnpm" },
      "`pnpm build`, then `pnpm preview`, serves",
    ],
  ])("is short and filled in for %s", async (_, options, expected) => {
    const agents = await write({ ...single, ...options });

    expect(agents).toContain(expected);
    // The skills index fills in the last placeholder.
    expect(agents.replace("{{SKILLS}}", "")).not.toContain("{{");
    // Agents load this file into every turn.
    expect(agents.length).toBeLessThan(11_000);
  });

  it("makes Claude Code load it unless the skills are for other agents", async () => {
    await write({ ...single, skills: ["agents"] });
    expect(existsSync(join(root, "CLAUDE.md"))).toBe(false);

    await write({ ...single, skills: [] });
    expect(readFileSync(join(root, "CLAUDE.md"), "utf-8")).toBe("@AGENTS.md\n");
  });
});

describe("guideText", () => {
  it("shows the sections of the installed plugins only", async () => {
    const forum = await guideText(templatePath, {
      ...single,
      plugins: ["forum"],
    });

    expect(forum).toContain("\nforum:\n");
    expect(forum).not.toContain("blog:");
    expect(forum).not.toContain("<!--");
    expect(forum).toContain("defineFeature");

    // A split app has no place for `src/features`, an API no pages.
    const api = await guideText(templatePath, { ...single, mode: "onlyApi" });
    expect(api).not.toContain("defineFeature");
    expect(api).not.toContain("## Look");
  });
});

describe("nextSteps", () => {
  const steps = {
    databaseUrl: "postgresql://localhost/app",
    dockerCommand: "bun run docker:dev",
    envFile: "`.env`",
    folder: "",
    install: undefined,
    plugins: ["forum" as const],
    start: "`./start.sh`",
    url: "http://localhost:3000",
    vitnode: "bun run vitnode",
  };

  it("says only how to run an app that is ready", () => {
    expect(nextSteps(steps)).not.toContain("Do first");
    expect(nextSteps(steps)).toContain("`./start.sh` serves http://");
  });

  it("describes the home page, which an app without a site does not have", () => {
    expect(nextSteps(steps)).toContain("the latest topics and the forums");
    expect(nextSteps({ ...steps, plugins: null })).not.toContain("home page");
  });

  it("names every step that is left", () => {
    const left = {
      ...steps,
      databaseUrl: undefined,
      folder: "crumb",
      install: "bun install",
    };

    expect(nextSteps(left)).toContain(
      "Do first:\n  cd crumb\n  bun install\n  Set POSTGRES_URL in `.env`",
    );
    expect(nextSteps({ ...left, docker: true })).toContain(
      "bun run docker:dev",
    );
  });
});
