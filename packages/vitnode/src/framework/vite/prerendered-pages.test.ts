import type { Nitro } from "nitro/types";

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
