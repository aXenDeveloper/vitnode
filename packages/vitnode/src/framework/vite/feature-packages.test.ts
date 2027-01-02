import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

import { vitNodeFeaturePackages } from "./feature-packages";

let root: string;
const install = (name: string, manifest: object) => {
  const dir = join(root, "node_modules", name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "package.json"), JSON.stringify(manifest));
};
const config = () =>
  (vitNodeFeaturePackages({ appRoot: root }).config as () => unknown)();

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "vitnode-feature-packages-"));
  install("vitnode-plugin-shop", { vitnode: { feature: "shop" } });
  install("hono", {});
});

afterEach(() => {
  rmSync(root, { force: true, recursive: true });
});

it("builds only the features among the dependencies from source", () => {
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({ dependencies: { hono: "1", "vitnode-plugin-shop": "1" } }),
  );

  expect(config()).toMatchObject({
    optimizeDeps: { exclude: ["vitnode-plugin-shop"] },
    ssr: { noExternal: ["vitnode-plugin-shop"] },
  });
});

it("changes nothing in an app without them", () => {
  writeFileSync(join(root, "package.json"), "{}");

  expect(config()).toBeUndefined();
});
