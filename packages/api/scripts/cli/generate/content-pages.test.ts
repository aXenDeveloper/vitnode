import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { GenerateContext } from "./generators";

import { findCalls, parseSource } from "./ast";
import { resolveContentFeatures, withPagePreset } from "./content-features";
import { planContentPages } from "./content-pages";
import { parseContentFields } from "./content-resource";
import { GenerationPlan } from "./plan";

let ctx: GenerateContext;

beforeEach(() => {
  const root = mkdtempSync(join(tmpdir(), "vitnode-content-pages-"));
  ctx = {
    notes: [],
    plan: new GenerationPlan(root),
    project: { alias: false, display: ".", id: "market", root },
    warnings: [],
  };
});

afterEach(() => {
  rmSync(ctx.project.root, { force: true, recursive: true });
});

const generate = (pages: string) =>
  planContentPages(
    ctx,
    "listings",
    {
      approval: true,
      comments: true,
      fields: parseContentFields(
        "title:text,price:number,description:richText,notes?:textarea,active:boolean",
      ),
      idStrategy: "serial",
      ownership: true,
      pages,
      reactions: true,
      search: "title",
      tests: true,
    },
    {
      adminPath: "market/listings",
      contentTypeId: "market.listings",
      permissionModule: "listings",
      publicApi: true,
      publicPath: "listings",
      tableName: "market_listings",
    },
  );

const addRoutes = (path: string) =>
  ctx.plan.create(
    "src/routes.ts",
    `import { definePluginRoutes, lazy, page } from "@vitnode/core/routing";

export const routes = definePluginRoutes([
  page("${path}", { component: lazy(() => import("./pages/home")) }),
]);
`,
    "fixture",
  );

describe("public content pages", () => {
  it("preserves existing routes and registers each requested page once", () => {
    addRoutes("/market");
    generate("list,details,create,edit,mine");

    const planned = ctx.plan.changes();
    for (const { path, after } of planned) {
      if (/\.tsx?$/.test(path)) parseSource(path, after);
    }
    const routes = parseSource(
      "src/routes.ts",
      ctx.plan.read("src/routes.ts") ?? "",
    );
    const paths = findCalls(routes.program, "page").map(call => {
      const arg = call.arguments[0];

      return arg?.type === "Literal" ? arg.value : null;
    });
    expect(paths).toEqual([
      "/market",
      "/listings",
      "/listings/create/new",
      "/listings/:id/edit",
      "/listings/owner/items",
      "/listings/:slug",
    ]);
  });

  it("compares dynamic route shapes even when parameter names differ", () => {
    addRoutes("/listings/:key");
    expect(() => generate("details")).toThrow("already exists");
  });

  it("does not create unrequested form or detail pages", () => {
    generate("list");
    const pages = ctx.plan
      .changes()
      .filter(change => change.path.endsWith(".tsx"));

    expect(pages.map(page => page.path)).toEqual([
      "src/pages/listings/list-page.tsx",
    ]);
  });
});

describe("CRUD preset", () => {
  const request = {
    fields: parseContentFields("title:text,items:int"),
    idStrategy: "serial" as const,
    pages: "crud",
  };

  it("plans a full owner workflow without widening the input", () => {
    const options = withPagePreset(request);
    const features = resolveContentFeatures("lists", options);

    expect(features).toMatchObject({
      create: true,
      owner: true,
      pages: ["list", "details", "create", "edit", "mine"],
      publication: true,
      publicApi: true,
      update: true,
      writable: ["title", "items"],
    });
    expect(options.tests).toBe(true);
    expect(request.pages).toBe("crud");
  });

  it("respects disabled tests and rejects conflicting access options", () => {
    expect(withPagePreset({ ...request, tests: false }).tests).toBe(false);
    expect(() => withPagePreset({ ...request, ownership: false })).toThrow(
      "owner writes",
    );
    expect(() => withPagePreset({ ...request, publicApi: false })).toThrow(
      "public reads",
    );
    expect(() =>
      resolveContentFeatures("lists", { ...request, pages: "crud,list" }),
    ).toThrow("cannot include");
  });
});

describe("feed preset", () => {
  const request = {
    fields: parseContentFields("title:text,body:richText,notes?:richText"),
    idStrategy: "serial" as const,
    pages: "feed",
  };

  it("previews one rich field and keeps approval settings", () => {
    const options = withPagePreset({ ...request, approval: true });
    const features = resolveContentFeatures("posts", options);

    expect(options).toMatchObject({
      approval: true,
      comments: true,
      ownership: true,
      reactions: true,
    });
    expect(features.listFields).toContain("body");
    expect(features.listFields).not.toContain("notes");
    expect(features.createFields).toContain("section");
    expect(features.writable).not.toContain("author");
  });

  it("refuses to silently override disabled interactions", () => {
    expect(() => withPagePreset({ ...request, reactions: false })).toThrow(
      "comments and reactions",
    );
    expect(() => withPagePreset({ ...request, comments: false })).toThrow(
      "comments and reactions",
    );
  });
});
