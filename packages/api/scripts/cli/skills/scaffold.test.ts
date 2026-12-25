import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { CreateCliReturn } from "../../../../create-vitnode-app/src/questions";
import type { ResultEnvelope } from "../json/result";

import { runCli } from "../index";
import { createFakeRuntime } from "../testing";

const scaffolder = join(import.meta.dirname, "../../../../create-vitnode-app");
const { version } = JSON.parse(
  readFileSync(join(scaffolder, "package.json"), "utf8"),
) as { version: string };

let temp: string;

beforeAll(() => {
  // Inside the package, so its dependencies resolve as they do installed.
  const cache = join(scaffolder, "node_modules", ".cache");
  mkdirSync(cache, { recursive: true });
  temp = mkdtempSync(join(cache, "vitnode-scaffold-"));
  for (const entry of ["package.json", "copy-of-vitnode-app"]) {
    symlinkSync(join(scaffolder, entry), join(temp, entry));
  }
  const typescript = createRequire(import.meta.url).resolve(
    "typescript/package.json",
  );
  execFileSync(
    process.execPath,
    [
      join(dirname(typescript), "bin/tsc"),
      "-p",
      join(scaffolder, "tsconfig.build.json"),
      "--outDir",
      join(temp, "dist"),
      "--tsBuildInfoFile",
      join(temp, "tsbuildinfo"),
    ],
    { stdio: "pipe" },
  );
}, 60_000);

afterAll(() => {
  rmSync(temp, { force: true, recursive: true });
});

/** Answers instead of flags: a "no" to a prompt has no flag of its own. */
const createWith = (name: string, answers: Partial<CreateCliReturn>) => {
  const root = join(temp, name);
  const module = pathToFileURL(join(temp, "dist/src/create/create-vitnode.js"));
  execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "--eval",
      `import { createVitNode } from ${JSON.stringify(module.href)};
       await createVitNode(JSON.parse(process.argv[1]));`,
      JSON.stringify({
        appName: name,
        docker: false,
        git: false,
        install: false,
        monorepo: false,
        oxlint: false,
        plugins: [],
        root,
        skills: ["agents", "claude"],
        ...answers,
      }),
    ],
    { cwd: temp, stdio: "pipe" },
  );

  return root;
};

const createFromFlags = (name: string, ...flags: string[]) => {
  execFileSync(
    process.execPath,
    [
      join(temp, "dist/src/index.js"),
      name,
      ..."--package-manager pnpm --mode onlyApi --monorepo --deploy node --no-plugins --oxlint --docker --skip-git --skip-install".split(
        " ",
      ),
      ...flags,
    ],
    { cwd: temp, stdio: "pipe" },
  );

  return join(temp, name);
};

const runJson = async (cwd: string, argv: string[]) => {
  const runtime = { ...createFakeRuntime({ cwd }), version };
  const code = await runCli([...argv, "--json"], runtime);

  return {
    code,
    envelope: JSON.parse(runtime.output()) as ResultEnvelope,
  };
};

describe("skills of a new project", () => {
  it.each<[string, string, Partial<CreateCliReturn>]>([
    [
      "npm-node",
      "",
      {
        deploy: "node",
        mode: "singleApp",
        packageManager: "npm",
        plugins: ["blog"],
      },
    ],
    [
      "pnpm-worker",
      "apps/web",
      {
        deploy: "cloudflare",
        docker: true,
        mode: "singleApp",
        monorepo: true,
        oxlint: true,
        packageManager: "pnpm",
      },
    ],
    [
      "bun-split",
      "apps/api",
      {
        deploy: "bun",
        mode: "apiMonorepo",
        oxlint: true,
        packageManager: "bun",
        plugins: ["blog", "forum"],
      },
    ],
    ["bun-api", "", { deploy: "bun", mode: "onlyApi", packageManager: "bun" }],
    [
      "pnpm-api",
      "apps/api",
      {
        deploy: "node",
        docker: true,
        mode: "onlyApi",
        monorepo: true,
        oxlint: true,
        packageManager: "pnpm",
      },
    ],
  ])(
    "%s: the installed CLI finds them current",
    async (name, app, answers) => {
      const root = createWith(name, answers);

      const { code, envelope } = await runJson(join(root, app), [
        "skills",
        "check",
      ]);

      expect(envelope.errors).toEqual([]);
      expect(envelope.data).toMatchObject({
        installed: true,
        notInstalled: [],
        targets: ["agents", "claude"],
      });
      expect(code).toBe(0);
      const agents = readFileSync(join(root, "AGENTS.md"), "utf8");
      expect(agents).toContain("vitnode:skills:start");
      expect(agents).not.toContain("{{");
    },
    60_000,
  );

  it("--no-skills keeps AGENTS.md, and --skills-target picks one agent", async () => {
    const without = createFromFlags("without", "--no-skills");

    expect(existsSync(join(without, "AGENTS.md"))).toBe(true);
    expect(readFileSync(join(without, "AGENTS.md"), "utf8")).not.toContain(
      "skills",
    );
    for (const folder of [".agents", ".claude", ".vitnode"]) {
      expect(existsSync(join(without, folder))).toBe(false);
    }

    const claude = createFromFlags("claude", "--skills-target", "claude");

    expect(existsSync(join(claude, ".agents"))).toBe(false);
    expect((await runJson(claude, ["skills", "check"])).code).toBe(0);
  }, 60_000);
});
