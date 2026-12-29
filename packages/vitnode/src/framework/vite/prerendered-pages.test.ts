import type { Nitro, PrerenderRoute } from "nitro/types";

import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

import { vitNodePrerenderedPagesNitroModule } from "./prerendered-pages";

it("keeps only the opted-in locale's public filename", () => {
  interface Route {
    contentType: string;
    fileName: string;
    route: string;
  }
  let generate: (route: Route) => void = () => {
    throw new Error("Missing prerender hook");
  };
  const nitro = {
    hooks: {
      hook: (name: string, handler: typeof generate) => {
        if (name === "prerender:generate") generate = handler;
      },
    },
    options: { handlers: [], virtual: {} },
  } as unknown as Nitro;
  void vitNodePrerenderedPagesNitroModule(["/pricing/"]).setup(nitro);
  const filename = (route: string) => {
    const page = {
      contentType: "text/html",
      fileName: route + "/index.html",
      route,
    };
    generate(page);
    return page.fileName;
  };
  expect(filename("/pricing")).toBe("/pricing/index.html");
  expect(filename("/pl/pricing")).not.toBe("/pl/pricing/index.html");
  expect(filename("/pricing/extra")).not.toBe("/pricing/extra/index.html");
});

it("writes Cloudflare defaults only for HTML and includes the shared overrides", async ({
  onTestFinished,
}) => {
  const dir = await mkdtemp(join(tmpdir(), "vitnode-prerender-"));
  onTestFinished(async () => await rm(dir, { recursive: true }));
  const file = join(dir, "_headers");
  const hooks = new Map<string, (route?: PrerenderRoute) => Promise<void>>();
  const nitro = {
    hooks: { hook: hooks.set.bind(hooks) },
    options: {
      handlers: [],
      output: { publicDir: dir },
      preset: "cloudflare-module",
      virtual: {},
    },
  } as unknown as Nitro;
  await vitNodePrerenderedPagesNitroModule(["/"], {
    headers: { "Referrer-Policy": "no-referrer" },
  }).setup(nitro);
  const generate = hooks.get("prerender:generate");
  const done = hooks.get("prerender:done");
  await generate?.({
    contentType: "application/json",
    fileName: "/search.json",
    route: "/search.json",
  });
  await done?.();
  expect(existsSync(file)).toBe(false);
  await generate?.({
    contentType: "text/html",
    fileName: "/index.html",
    route: "/",
  });
  await done?.();
  expect(await readFile(file, "utf8")).toContain(
    "referrer-policy: no-referrer",
  );
});
