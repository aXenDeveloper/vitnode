import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  postcssBrowserEmptyImports,
  VITNODE_CLIENT_DEPENDENCIES,
} from "./optimize-deps";

const POSTCSS_INPUT =
  "/repo/node_modules/.pnpm/postcss@8.5.28/node_modules/postcss/lib/input.js";

const hooks = postcssBrowserEmptyImports() as unknown as {
  load: { filter: { id: RegExp }; handler: (id: string) => string };
  resolveId: {
    filter: { id: RegExp };
    handler: (id: string, importer: string | undefined) => null | string;
  };
};

const resolve = (id: string, importer: string | undefined) =>
  hooks.resolveId.filter.id.test(id)
    ? hooks.resolveId.handler(id, importer)
    : null;

const load = (id: string) =>
  hooks.load.filter.id.test(id) ? hooks.load.handler(id) : null;

describe("postcss Node-only imports in the browser pre-bundle", () => {
  it.each(["fs", "path", "source-map-js", "url"])(
    "gives postcss an empty `%s` module instead of the warning stub",
    specifier => {
      const resolved = resolve(specifier, POSTCSS_INPUT);

      expect(resolved).not.toBeNull();
      expect(load(resolved ?? "")).toBe("module.exports = {};");
    },
  );

  it("leaves the same imports alone for every other package", () => {
    expect(
      resolve("path", "/repo/node_modules/sanitize-html/index.js"),
    ).toBeNull();
    expect(resolve("path", undefined)).toBeNull();
  });

  it("leaves postcss's other imports alone", () => {
    expect(resolve("nanoid/non-secure", POSTCSS_INPUT)).toBeNull();
    expect(load("/repo/node_modules/postcss/lib/postcss.js")).toBeNull();
  });
});

describe("VITNODE_CLIENT_DEPENDENCIES", () => {
  /** Pre-bundled by the React and Router plugins, or never in the browser. */
  const elsewhere =
    /^(?:node:|@vitnode\/|react(?:-dom)?(?:\/|$)|@tanstack\/(?:react-router|react-start|router-core)(?:\/|$))/;

  it("lists every package the components and views import", () => {
    const source = join(import.meta.dirname, "../..");
    const imported = ["components", "tanstack/layout", "views"]
      .flatMap(folder =>
        readdirSync(join(source, folder), {
          encoding: "utf8",
          recursive: true,
        }).map(file => join(source, folder, file)),
      )
      .filter(
        file => /\.tsx?$/.test(file) && !/\.(?:test|server)\.tsx?$/.test(file),
      )
      .flatMap(file =>
        [
          ...readFileSync(file, "utf8").matchAll(
            /^(?:import|export)(?! type)[^;]*?from "((?!@\/)[^".][^"]*)"|import\("((?!@\/)[^".][^"]*)"\)/gm,
          ),
        ].map(([, from, dynamic]) => from ?? dynamic),
      )
      .filter(specifier => !elsewhere.test(specifier));
    const listed = new Set<string>(VITNODE_CLIENT_DEPENDENCIES);

    expect(imported).toContain("@base-ui/react/dialog");
    expect([...new Set(imported)].filter(name => !listed.has(name))).toEqual(
      [],
    );
  });
});
