import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { Install } from "./packages";

import { findFeaturePackages } from "../../../src/lib/feature-packages";
import { isPluginPackage } from "../plugins/discover";
import { createTestContext } from "../testing";
import { prepareFeaturePackages } from "./packages";

let root: string;
let installs: string[];

const write = (path: string, source: object | string = "") => {
  const file = join(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(
    file,
    typeof source === "string" ? source : JSON.stringify(source),
  );
};
const read = (path: string): string => readFileSync(join(root, path), "utf8");
const json = (path: string) =>
  JSON.parse(read(path)) as Record<string, Record<string, string>>;

/** Links what the app lists, as a package manager does. */
const linkPackages: Install = async ({ packageManager }) => {
  installs.push(packageManager);
  for (const app of ["", "apps/web/"]) {
    const plugin = join(root, "plugins", "shop");
    if (!existsSync(join(root, app, "package.json"))) continue;
    if (
      !(
        "vitnode-plugin-shop" in (json(`${app}package.json`).dependencies ?? {})
      )
    )
      continue;
    const link = join(root, app, "node_modules", "vitnode-plugin-shop");
    mkdirSync(dirname(link), { recursive: true });
    if (!existsSync(link)) symlinkSync(plugin, link, "junction");
  }

  return Promise.resolve({ code: 0, output: "" });
};

const prepare = async (cwd = "", install = linkPackages) => {
  const { context, runtime } = createTestContext({ cwd: join(root, cwd) });

  return {
    isChanged: await prepareFeaturePackages(context, { install }),
    output: runtime.output(),
  };
};

const writeApp = (dir = "", manifest: object = {}) => {
  write(`${dir}package.json`, {
    dependencies: {
      "@phosphor-icons/react": "^2.1.10",
      "@vitnode/api": "2.3.4",
      "@vitnode/core": "^2.3.4",
      react: "^19.3",
    },
    ...manifest,
  });
  write(`${dir}node_modules/@vitnode/api/package.json`, { version: "2.3.4" });
  write(`${dir}src/vitnode.config.ts`);
  write(`${dir}src/vitnode.api.config.ts`);
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "vitnode-packages-"));
  installs = [];
});

afterEach(() => {
  rmSync(root, { force: true, recursive: true });
});

describe("a new folder in plugins", () => {
  it.each([
    ["bun", "workspace:*"],
    ["npm", "*"],
  ])("becomes a package of the app with %s", async (manager, range) => {
    writeApp("", { packageManager: `${manager}@1.0.0` });
    write("plugins/shop/server.ts", 'import { a } from "./a";');

    expect((await prepare()).output).toContain("plugins/shop a package");

    expect(installs).toEqual([manager]);
    expect(json("plugins/shop/package.json")).toMatchObject({
      name: "vitnode-plugin-shop",
      peerDependencies: {
        "@vitnode/api": "^2.3.4",
        "@vitnode/core": "^2.3.4",
        react: "^19.3",
      },
      vitnode: { feature: "shop" },
    });
    expect(json("package.json")).toMatchObject({
      dependencies: { "vitnode-plugin-shop": range },
      workspaces: ["plugins/*"],
    });
    expect(findFeaturePackages(root)).toMatchObject([
      { label: "plugins/shop", name: "shop" },
    ]);
    expect(isPluginPackage(join(root, "plugins/shop"))).toBe(false);
    expect((await prepare()).isChanged).toBe(false);
  });

  it("is added to the workspace file of pnpm, which keeps its settings", async () => {
    writeApp("", { packageManager: "pnpm@10.0.0" });
    write("pnpm-workspace.yaml", "onlyBuiltDependencies:\n  - esbuild\n");
    write("plugins/shop/server.ts");

    await prepare();

    expect(read("pnpm-workspace.yaml")).toBe(
      "packages:\n  - 'plugins/*'\n\nonlyBuiltDependencies:\n  - esbuild\n",
    );
    expect(json("package.json").workspaces).toBeUndefined();
  });

  it("is a dependency of the app in a monorepo", async () => {
    write("package.json", {
      packageManager: "bun@1.0.0",
      workspaces: ["apps/*", "plugins/*"],
    });
    writeApp("apps/web/");
    write("plugins/shop/server.ts");

    await prepare("apps/web");

    expect(json("apps/web/package.json").dependencies).toHaveProperty(
      "vitnode-plugin-shop",
    );
    expect(json("package.json").workspaces).toEqual(["apps/*", "plugins/*"]);
  });

  it("is refused before anything is written when its name can't be a URL", async () => {
    writeApp();
    write("plugins/My_Shop/server.ts");

    await expect(prepare()).rejects.toThrow("plugins/My_Shop");
    expect(existsSync(join(root, "plugins/My_Shop/package.json"))).toBe(false);
  });

  it("is refused by an app without an API of its own", async () => {
    writeApp();
    rmSync(join(root, "src/vitnode.api.config.ts"));
    write("plugins/shop/server.ts");

    await expect(prepare()).rejects.toThrow("--plugin shop");
    expect(installs).toEqual([]);
  });
});

describe("a feature package", () => {
  beforeEach(async () => {
    writeApp("", { packageManager: "bun@1.0.0" });
    write("plugins/shop/server.ts");
    await prepare();
  });

  it("gets what a page added later needs, and keeps the rest", async () => {
    const manifest = json("plugins/shop/package.json");
    write("plugins/shop/package.json", { ...manifest, version: "4.0.0" });
    write(
      "plugins/shop/page.tsx",
      'import { GiftIcon } from "@phosphor-icons/react";',
    );

    await prepare();

    expect(json("plugins/shop/package.json")).toMatchObject({
      exports: { "./page": "./page.tsx", "./server": "./server.ts" },
      peerDependencies: { "@phosphor-icons/react": "^2.1.10" },
      version: "4.0.0",
    });
  });

  it("is taken out of the app with its folder", async () => {
    rmSync(join(root, "plugins/shop"), { recursive: true });

    expect((await prepare()).output).toContain("Removed vitnode-plugin-shop");
    expect(json("package.json").dependencies).not.toHaveProperty(
      "vitnode-plugin-shop",
    );
  });

  it("is installed again after an install that failed", async () => {
    rmSync(join(root, "node_modules/vitnode-plugin-shop"));

    await expect(
      prepare("", async () => Promise.resolve({ code: 1, output: "offline" })),
    ).rejects.toMatchObject({ details: ["offline"] });
    expect((await prepare()).isChanged).toBe(true);
  });
});

it("leaves other packages in plugins alone", async () => {
  writeApp();
  write("plugins/blog/server.ts");
  write("plugins/blog/package.json", { name: "blog" });

  expect((await prepare()).isChanged).toBe(false);
});
