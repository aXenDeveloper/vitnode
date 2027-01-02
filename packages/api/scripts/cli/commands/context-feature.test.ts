import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { featureContext } from "../feature/catalog";
import { runCli } from "../index";
import { createFakeRuntime } from "../testing";

describe("feature selection", () => {
  it.each([
    ["room reservation", "bookings", "availability"],
    ["online COURSE", "courses", "relations"],
    ["private help-desk tickets", "support", "permissions"],
    ["support forum", "social", "forum"],
    ["social feed", "social", "reactions"],
    ["job board", "listings", "approvals"],
    ["roads and uploads", "custom", "routes"],
  ])("selects a recipe for %s", (query, feature, capability) => {
    const data = featureContext(query, []);

    expect(data.feature).toBe(feature);
    expect(data.capabilities.map(item => item.id)).toContain(capability);
  });

  it("previews public listings only with the full generator", () => {
    const flags = ["--ownership", "--pages", "--tests", "--approval"];
    const basic = featureContext("listings", [], flags);
    expect(basic.example).not.toContain("--pages");
    const full = featureContext("listings", [], [...flags, "--search"]);
    expect(full.example).toContain("--approval --search title");
    expect(full.example).toContain("--tests --dry-run");
  });

  it("keeps private support requests out of public content", () => {
    const data = featureContext("support tickets with comments", []);

    expect(data.capabilities.map(item => item.id)).not.toContain("publicApi");
  });
});

describe("vitnode context --feature", () => {
  let root: string;

  const write = (name: string, value: string) => {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, value);
  };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "vitnode-feature-"));
    write("package.json", JSON.stringify({ workspaces: ["web", "plugins/*"] }));
    write(
      "web/package.json",
      JSON.stringify({
        dependencies: { "@site/marketplace": "*", "ads-utils": "*" },
      }),
    );
    write("web/src/vitnode.config.ts", 'throw new Error("do not load")');
  });

  afterEach(() => {
    rmSync(root, { force: true, recursive: true });
  });

  it("bounds the short plan and keeps its access guidance", async () => {
    for (let i = 0; i < 7; i++) {
      const dir = `plugins/tickets-${String(i)}`;
      write(
        `${dir}/package.json`,
        JSON.stringify({
          dependencies: { "@vitnode/core": "*" },
          name: `@site/tickets-${String(i)}`,
        }),
      );
      write(`${dir}/src/config.tsx`, "export {};");
    }

    const runtime = createFakeRuntime({ cwd: root });
    const args = ["context", "--feature", "tickets", "--compact", "--json"];
    expect(await runCli(args, runtime)).toBe(0);
    expect(JSON.parse(runtime.output())).toMatchObject({
      data: {
        capabilities: ["routes", "permissions"],
        example: "vitnode g module tickets --dry-run",
        pluginOwns: expect.stringContaining("private"),
        plugins: expect.any(Array),
        totalMatches: 7,
      },
      ok: true,
    });
    const plan = JSON.parse(runtime.output()) as {
      data: { plugins: string[] };
    };
    expect(plan.data.plugins).toHaveLength(5);
    expect(runtime.output()).not.toContain("https://");
  });

  it("separates plugin matches from recommendations", async () => {
    for (const [dir, name] of [
      ["plugins/listings", "@site/listings"],
      ["plugins/other", "downloads"],
      ["web/node_modules/@site/marketplace", "@site/marketplace"],
    ]) {
      write(
        `${dir}/package.json`,
        JSON.stringify({
          dependencies: { "@vitnode/core": "*" },
          description: "private description",
          name,
        }),
      );
      write(`${dir}/src/config.tsx`, 'throw new Error("do not load")');
    }
    write("web/node_modules/ads-utils/package.json", '{"name":"ads-utils"}');

    const runtime = createFakeRuntime({ cwd: join(root, "web") });
    const code = await runCli(
      ["context", "--feature", "classified ads", "--json"],
      runtime,
    );

    expect(code).toBe(0);
    expect(runtime.errors()).toBe("");
    expect(runtime.output()).not.toContain("private description");
    expect(JSON.parse(runtime.output())).toMatchObject({
      command: "context",
      data: {
        capabilities: expect.arrayContaining([
          expect.objectContaining({ id: "publicWrite" }),
          expect.objectContaining({ id: "threads" }),
          expect.objectContaining({ id: "reactions" }),
        ]),
        example: expect.stringContaining("--dry-run"),
        feature: "listings",
        plugins: {
          candidates: ["@site/listings", "@site/marketplace"],
          checked: 3,
        },
      },
      errors: [],
      ok: true,
      schemaVersion: 1,
      warnings: [],
    });
  });

  it("keeps context --compact small without a feature prompt", async () => {
    write(
      "package.json",
      '{"name":"example","dependencies":{"@vitnode/api":"^2.0.0"}}',
    );
    write("src/vitnode.api.config.ts", "export default buildApiConfig({});");
    write("drizzle.config.ts", 'throw new Error("do not load")');
    const get = async (args: string[]) => {
      const runtime = createFakeRuntime({ cwd: root });
      expect(await runCli(["context", "--json", ...args], runtime)).toBe(0);

      return JSON.parse(runtime.output()).data;
    };
    const full = await get([]);
    const compact = await get(["--compact"]);
    expect(compact.paths).toEqual(full.paths);
    expect(compact.ambiguous).toEqual(full.ambiguous);
    expect(compact).not.toHaveProperty("capabilities");
    expect(JSON.stringify(compact).length).toBeLessThan(
      JSON.stringify(full).length,
    );
  });

  it("prints helper names without interpolating the query", async () => {
    const runtime = createFakeRuntime({ cwd: root });
    const code = await runCli(
      ["context", "--feature=classified ads $SECRET", "--plain"],
      runtime,
    );

    expect(code).toBe(0);
    expect(runtime.output()).toContain("useContentPublicWrite");
    expect(runtime.output()).toContain('publish: "approve"');
    expect(runtime.output()).not.toContain("$SECRET");
  });

  it.each(["", "  "])("rejects a missing or blank value %j", async value => {
    const runtime = createFakeRuntime({ cwd: root });
    const code = await runCli(
      ["context", "--json", "--feature", ...(value ? [value] : [])],
      runtime,
    );

    expect(code).toBe(2);
    expect(JSON.parse(runtime.output())).toMatchObject({
      data: null,
      errors: [{ code: "usage.missing_feature" }],
      ok: false,
    });
  });
});
