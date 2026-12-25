import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PackageJSON } from "../helpers/packages-json.js";

import {
  apiScripts,
  createPackageJSON,
  i18nCliCommand,
  rootScripts,
  singleAppScripts,
  webScripts,
} from "./create-package-json.js";

// Reads the CLI's own package.json relative to `dist`, so not from `src`.
vi.mock("../helpers/get-vitnode-package-version.js", () => ({
  getVitnodePackageVersion: vi.fn().mockResolvedValue("^9.9.9-canary.1"),
}));

describe("generated scripts", () => {
  it("map each i18n script to its vitnode i18n subcommand", () => {
    expect(i18nCliCommand("i18n:check")).toBe("vitnode i18n check");
    expect(i18nCliCommand("i18n:update:ai")).toBe("vitnode i18n update-ai");
  });

  it("run a Bun API through vitnode too, with nothing to build", () => {
    const scripts = apiScripts("bun", false, false, true, "app");

    expect(scripts).toMatchObject({
      dev: "vitnode dev",
      start: "vitnode start",
    });
    expect(scripts).not.toHaveProperty("build");
  });

  it("build and start a Node API through vitnode", () => {
    expect(apiScripts("pnpm", false, false, true, "app")).toMatchObject({
      build: "vitnode build",
      dev: "vitnode dev",
      start: "vitnode start",
    });
  });

  it("lint every app with type-aware Oxlint when Oxlint is chosen", () => {
    const oxlint = {
      lint: "oxlint --type-aware",
      "lint:fix": "oxlint --type-aware --fix",
    };

    expect(apiScripts("pnpm", true, false, false, "app")).toMatchObject(oxlint);
    expect(singleAppScripts(true, false, "app")).toMatchObject(oxlint);
    expect(webScripts(true)).toMatchObject(oxlint);
  });

  it("add the Oxfmt format script to the root, the single app and a standalone API", () => {
    expect(singleAppScripts(true, false, "app")).toHaveProperty(
      "format",
      "oxfmt",
    );
    expect(apiScripts("pnpm", true, false, true, "app")).toHaveProperty(
      "format",
    );
    expect(rootScripts(true, false, "app", "pnpm", "apps/web")).toMatchObject({
      lint: "turbo lint",
      format: "oxfmt",
    });
    expect(apiScripts("pnpm", true, false, false, "app")).not.toHaveProperty(
      "format",
    );
    expect(webScripts(true)).not.toHaveProperty("format");
  });

  it.each([
    ["my-app_2", "my-app_2-vitnode-dev"],
    ["example.com", "example-com-vitnode-dev"],
    ["-app", "app-vitnode-dev"],
  ])(
    "give Docker Compose a project name it accepts for %s",
    (name, project) => {
      expect(singleAppScripts(false, true, name)["docker:dev"]).toBe(
        `docker compose -f ./docker-compose.yml -p ${project} up -d`,
      );
    },
  );

  it("skip lint and format scripts without Oxlint", () => {
    const scripts = singleAppScripts(false, false, "app");

    expect(scripts).not.toHaveProperty("lint");
    expect(scripts).not.toHaveProperty("format");
  });
});

describe("generated dependencies", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "create-vitnode-app-"));
    await mkdir(join(root, "apps", "api"), { recursive: true });
    await mkdir(join(root, "apps", "web"), { recursive: true });
  });

  afterEach(async () => {
    await rm(root, { force: true, recursive: true });
  });

  // An empty version installs npm's `latest`, which can be another release
  // than the one the rest of the app uses.
  it.each([
    { files: ["."], mode: "singleApp", monorepo: false },
    { files: [".", "apps/web"], mode: "singleApp", monorepo: true },
    { files: [".", "apps/api", "apps/web"], mode: "apiMonorepo" },
    { files: ["."], mode: "onlyApi", monorepo: false },
    { files: [".", "apps/api"], mode: "onlyApi", monorepo: true },
  ] as const)(
    "list each package once, with a version, for $mode (monorepo: $monorepo)",
    async ({ files, mode, monorepo }) => {
      await createPackageJSON({
        appName: "app",
        deploy: "bun",
        mode,
        monorepo,
        oxlint: true,
        packageManager: "bun",
        plugins: [],
        root,
      });

      for (const file of files) {
        const { dependencies = {}, devDependencies = {} }: PackageJSON =
          JSON.parse(await readFile(join(root, file, "package.json"), "utf-8"));
        const entries = [
          ...Object.entries(dependencies),
          ...Object.entries(devDependencies),
        ];
        const names = entries.map(([name]) => name);

        expect(entries.filter(([, version]) => !version)).toEqual([]);
        expect(names).toEqual([...new Set(names)]);
        for (const [name, version] of entries) {
          if (name.startsWith("@vitnode/")) {
            expect(version).toBe("^9.9.9-canary.1");
          }
        }
      }
    },
  );
});
