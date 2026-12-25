import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { inspectProject } from "./context";

const VERSION = "2.0.0-canary.18";
const RANGE = `^${VERSION}`;

let root: string;

const write = (path: string, content: unknown) => {
  const file = join(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(
    file,
    typeof content === "string" ? content : JSON.stringify(content),
  );
};

/** Importing any of these fails the test: context may only read them. */
const THROWS = 'throw new Error("context must not run project code");\n';

const web = (dir: string, { api = false, vite = "nitro({})" } = {}) => {
  write(`${dir}vite.config.ts`, `${THROWS}export default [${vite}];\n`);
  write(
    `${dir}src/vitnode.config.ts`,
    `import { blogPlugin } from "@vitnode/blog/config";\n${THROWS}export const vitNodeConfig = buildConfig({ plugins: [blogPlugin()] });\n`,
  );
  if (api) apiConfig(dir);
};

const apiConfig = (dir: string, plugins = "[]") => {
  write(
    `${dir}src/vitnode.api.config.ts`,
    `import { blogApiPlugin } from "@vitnode/blog/config.api";\n${THROWS}export const vitNodeApiConfig = buildApiConfig({ plugins: ${plugins} });\n`,
  );
  write(`${dir}drizzle.config.ts`, THROWS);
};

const manifest = (dir: string, runtime = "node", extra = {}) => {
  write(`${dir}package.json`, {
    dependencies: { "@vitnode/api": RANGE },
    name: dir === "" ? "shop" : dir.split("/")[1],
    scripts: { build: "SECRET=1 vitnode build", dev: "vitnode dev" },
    vitnode: { runtime },
    ...extra,
  });
};

const workspaceRoot = (extra = {}) => {
  write("package.json", {
    name: "shop",
    scripts: { dev: "turbo dev" },
    workspaces: ["apps/*", "plugins/*"],
    ...extra,
  });
};

const inspect = (dir = "") => inspectProject(join(root, dir), VERSION);

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "vitnode-context-")));
});

afterEach(() => {
  rmSync(root, { force: true, recursive: true });
});

describe("inspectProject", () => {
  it.each([
    {
      build: () => {
        manifest("");
        web("", { api: true });
        write("package-lock.json", "{}");
      },
      expected: {
        deployTarget: "node",
        mode: "singleApp",
        packageManager: "npm",
        paths: { api: ".", current: ".", database: ".", web: "." },
        workspace: false,
      },
      from: "",
      shape: "a single app at the root",
    },
    {
      build: () => {
        workspaceRoot({ packageManager: "pnpm@11.2.0" });
        manifest("apps/web/");
        web("apps/web/", {
          api: true,
          vite: 'nitro({ preset: "cloudflare-module" })',
        });
        write("apps/web/wrangler.jsonc", "{}");
      },
      expected: {
        deployTarget: "cloudflare",
        mode: "singleApp",
        packageManager: "pnpm",
        packageManagerVersion: "11.2.0",
        paths: {
          api: "apps/web",
          current: "apps/web",
          database: "apps/web",
          web: "apps/web",
        },
        workspace: true,
      },
      from: "apps/web/src",
      shape: "a single app in apps/web, from a nested folder",
    },
    {
      build: () => {
        workspaceRoot({ packageManager: "bun@1.5.0" });
        manifest("apps/web/", "bun");
        web("apps/web/", { vite: 'nitro({ preset: "bun" })' });
        manifest("apps/api/", "bun");
        apiConfig("apps/api/");
      },
      expected: {
        deployTarget: "bun",
        mode: "apiMonorepo",
        packageManager: "bun",
        paths: {
          api: "apps/api",
          current: ".",
          database: "apps/api",
          web: "apps/web",
        },
        workspace: true,
      },
      from: "",
      shape: "split web and API apps, from the workspace root",
    },
    {
      build: () => {
        manifest("", "bun");
        apiConfig("");
        write("bun.lock", "");
      },
      expected: {
        deployTarget: "bun",
        mode: "onlyApi",
        packageManager: "bun",
        paths: { api: ".", current: ".", database: ".", web: null },
        workspace: false,
      },
      from: "",
      shape: "an API alone at the root",
    },
    {
      build: () => {
        workspaceRoot();
        write("pnpm-lock.yaml", "");
        manifest("apps/api/");
        apiConfig("apps/api/");
      },
      expected: {
        deployTarget: "node",
        mode: "onlyApi",
        packageManager: "pnpm",
        paths: {
          api: "apps/api",
          current: "apps/api",
          database: "apps/api",
          web: null,
        },
        workspace: true,
      },
      from: "apps/api",
      shape: "an API alone in apps/api",
    },
  ])("describes $shape", ({ build, expected, from }) => {
    build();
    const before = readdirSync(root, { recursive: true });

    expect(inspect(from).context).toMatchObject({
      ...expected,
      ambiguous: [],
    });
    expect(readdirSync(root, { recursive: true })).toEqual(before);
  });

  it("tells declared, installed and registered apart", () => {
    workspaceRoot();
    manifest("apps/web/", "node", {
      dependencies: { "@vitnode/api": RANGE, "@vitnode/forum": RANGE },
    });
    web("apps/web/", { api: true });
    write("apps/web/node_modules/@vitnode/api/package.json", {
      name: "@vitnode/api",
      version: "2.0.0-canary.17",
    });
    write("plugins/notes/package.json", {
      dependencies: { "@vitnode/core": RANGE },
      name: "@acme/notes",
      version: "0.3.0",
    });
    write("plugins/notes/src/config.tsx", THROWS);

    const { context, warnings } = inspect("plugins/notes");

    expect(context.packages).toEqual([
      {
        declared: [{ field: "dependencies", path: "apps/web", range: RANGE }],
        id: "@vitnode/api",
        installed: [{ path: "apps/web", version: "2.0.0-canary.17" }],
      },
      {
        declared: [
          { field: "dependencies", path: "plugins/notes", range: RANGE },
        ],
        id: "@vitnode/core",
        installed: [{ path: "plugins/notes", version: null }],
      },
      {
        declared: [{ field: "dependencies", path: "apps/web", range: RANGE }],
        id: "@vitnode/forum",
        installed: [{ path: "apps/web", version: null }],
      },
    ]);
    expect(context.plugins).toMatchObject([
      {
        id: "@acme/notes",
        path: "plugins/notes",
        registered: { api: "notRegistered", web: "notRegistered" },
        source: "workspace",
      },
      {
        id: "@vitnode/blog",
        installedVersion: null,
        registered: { api: "notRegistered", web: "registered" },
      },
    ]);
    expect(context.cli.matchesProject).toBe(false);
    expect(warnings.map(({ code }) => code)).toEqual([
      "project.dependencies_missing",
    ]);
  });

  it("warns when apps resolved different versions of one package", () => {
    workspaceRoot();
    manifest("apps/web/", "node", { devDependencies: { "@vitnode/api": "" } });
    web("apps/web/");
    manifest("apps/api/");
    apiConfig("apps/api/");
    write("node_modules/@vitnode/api/package.json", { version: VERSION });
    write("apps/web/node_modules/@vitnode/api/package.json", {
      version: "2.0.0-canary.13",
    });

    const { context, warnings } = inspect();

    expect(context.packages[0]?.declared).toEqual([
      { field: "dependencies", path: "apps/api", range: RANGE },
      { field: "dependencies", path: "apps/web", range: RANGE },
      { field: "devDependencies", path: "apps/web", range: "" },
    ]);
    expect(warnings).toEqual([
      expect.objectContaining({
        code: "project.versions_differ",
        details: ["apps/api: 2.0.0-canary.18", "apps/web: 2.0.0-canary.13"],
      }),
    ]);
  });

  it("finds a workspace plugin that has only an API", () => {
    workspaceRoot();
    manifest("plugins/audit/");
    write("plugins/audit/src/config.api.ts", THROWS);

    expect(inspect("plugins/audit").context.plugins).toMatchObject([
      { id: "audit", path: "plugins/audit", source: "workspace" },
    ]);
  });

  it("reports a plugin list it cannot read as unknown", () => {
    manifest("");
    web("", { api: true });
    apiConfig("", "[...shared, blogApiPlugin()]");

    const [blog] = inspect().context.plugins;
    expect(blog?.registered.api).toBe("registered");

    apiConfig("", "shared");
    expect(inspect().context.plugins[0]?.registered.api).toBe("unknown");

    // The spread may replace the list before it.
    apiConfig("", "[blogApiPlugin()], ...overrides");
    expect(inspect().context.plugins[0]?.registered.api).toBe("unknown");
  });

  it("does not guess between lockfiles of different package managers", () => {
    manifest("");
    web("", { api: true });
    write("bun.lock", "");
    write("package-lock.json", "{}");

    const { context, warnings } = inspect();

    expect(context).toMatchObject({
      ambiguous: ["packageManager"],
      lockfiles: ["bun.lock", "package-lock.json"],
      packageManager: null,
    });
    expect(warnings).toContainEqual(
      expect.objectContaining({ code: "project.package_manager_ambiguous" }),
    );
  });

  it("reports contradicting deploy targets, never one from the package manager", () => {
    manifest("", "bun", { packageManager: "bun@1.5.0" });
    web("", { api: true });
    write("wrangler.toml", "");
    expect(inspect().context).toMatchObject({
      ambiguous: ["deployTarget"],
      deployTarget: null,
    });

    rmSync(join(root, "wrangler.toml"));
    manifest("", undefined, { packageManager: "bun@1.5.0", vitnode: {} });
    expect(inspect().context.deployTarget).toBeNull();
  });

  it("keeps an app inside another repository its own project", () => {
    workspaceRoot();
    manifest("sandbox/app/");
    web("sandbox/app/", { api: true });

    expect(inspect("sandbox/app").context).toMatchObject({
      paths: { web: "." },
      workspace: false,
    });
  });

  it("refuses a project that has nothing to do with VitNode", () => {
    write("package.json", { name: "x" });

    expect(() => inspect()).toThrow(
      expect.objectContaining({ code: "project.not_vitnode" }),
    );
  });
});
