import { build } from "vite";
import { expect, it } from "vitest";

import { createSharedIcons, vitNodeClientChunks } from "./client-chunks";

const installed = "/node_modules/@vitnode/core/dist/src/icon-data/";
const phosphor = "/node_modules/@phosphor-icons/react/dist/";

it("tree-shakes the SSR barrel and keeps deferred icons, controls and picker groups lazy", async () => {
  const sources = new Map([
    [
      "/editor.js",
      `import { groups } from "${installed}_index.js";
      import { terms } from "${installed}_terms.js";
      import { form } from "/node_modules/@base-ui/react/internals/form.js";
      import { MusicNotesIcon } from "@phosphor-icons/react/ssr";
      console.log(groups[0](), terms, form, MusicNotesIcon);`,
    ],
    [
      "/index.js",
      `import { SpinnerGapIcon as Busy } from "@phosphor-icons/react/ssr";
      import { button } from "/node_modules/@base-ui/react/button/index.js";
      console.log(button, Busy, () => import("/editor.js"));`,
    ],
    [
      "/node_modules/@base-ui/react/button/index.js",
      'export const button = "button";',
    ],
    [
      "/node_modules/@base-ui/react/internals/form.js",
      'export const form = "form";',
    ],
    [installed + "_group-0.js", 'export const icons = ["spinner", "music"];'],
    [
      installed + "_index.js",
      `export const groups = [() => import("${installed}_group-0.js")];`,
    ],
    [installed + "_terms.js", 'export const terms = ["music", "spinner"];'],
  ]);
  const output = await build({
    configFile: false,
    logLevel: "silent",
    publicDir: false,
    plugins: [
      vitNodeClientChunks(),
      {
        name: "fixture",
        enforce: "pre",
        resolveId: id => (sources.has(id) ? id : null),
        load: id => sources.get(id),
      },
    ],
    build: { write: false, rolldownOptions: { input: "/index.js" } },
  });
  const result = Array.isArray(output) ? output[0] : output;
  if (!("output" in result)) throw new Error("Expected a single build");
  const chunks = result.output.filter(file => file.type === "chunk");
  const entry = chunks.find(chunk => chunk.isEntry);
  const seen = new Set([entry?.fileName]);
  for (const name of seen) {
    for (const child of chunks.find(chunk => chunk.fileName === name)
      ?.imports ?? [])
      seen.add(child);
  }
  const modules = chunks
    .filter(chunk => seen.has(chunk.fileName))
    .flatMap(chunk => chunk.moduleIds);
  const shared = chunks.find(chunk => chunk.name === "shared-icons");
  expect(seen.has(shared?.fileName)).toBe(true);
  const iconModules = chunks
    .flatMap(chunk => chunk.moduleIds)
    .filter(id => id.includes(phosphor))
    .map(id => id.split(phosphor)[1]);
  expect(iconModules.sort()).toEqual([
    "defs/MusicNotes.es.js",
    "defs/SpinnerGap.es.js",
    "lib/SSRBase.es.js",
    "ssr/MusicNotes.es.js",
    "ssr/SpinnerGap.es.js",
  ]);
  for (const id of ["defs/SpinnerGap", "ssr/SpinnerGap", "lib/SSRBase"]) {
    expect(shared?.moduleIds.some(path => path.endsWith(id + ".es.js"))).toBe(
      true,
    );
  }
  expect(modules.some(path => path.endsWith("/MusicNotes.es.js"))).toBe(false);
  expect(modules).toContain("/node_modules/@base-ui/react/button/index.js");
  for (const path of [
    installed + "_index.js",
    installed + "_terms.js",
    installed + "_group-0.js",
    "/node_modules/@base-ui/react/internals/form.js",
  ]) {
    expect(chunks.some(chunk => chunk.moduleIds.includes(path))).toBe(true);
    expect(modules).not.toContain(path);
  }
});

it("counts distinct consumers of named SSR imports, ignoring type bindings", () => {
  const icons = createSharedIcons();
  const file = phosphor + "ssr/ArrowUp.es.js";
  const code = 'import { ArrowUpIcon as Up } from "@phosphor-icons/react/ssr"';
  icons.add(code, "a");
  icons.add(code, "a");
  icons.add("import { ArrowUpIcon } from '@phosphor-icons/react/ssr'", "b");
  icons.add(
    "import type { ArrowUpIcon } from '@phosphor-icons/react/ssr'",
    "types",
  );
  icons.add(
    "import {type ArrowUpIcon} from '@phosphor-icons/react/ssr'",
    "inline-types",
  );
  expect(icons.test(file)).toBe(false);

  icons.add('import{ArrowUpIcon as i}from"@phosphor-icons/react/ssr"', "c");
  expect(icons.test(file)).toBe(true);
  expect(icons.test(file.replaceAll("/", "\\"))).toBe(true);
  expect(icons.test(phosphor + "defs/ArrowUp.es.js")).toBe(true);
  expect(icons.test(phosphor + "ssr/X.es.js")).toBe(false);
  expect(icons.test(file.replace("@phosphor-icons", "another-package"))).toBe(
    false,
  );
  expect(createSharedIcons().test(file)).toBe(false);
});

it("groups the mobile menu's icons without promoting other single imports", () => {
  const icons = createSharedIcons();
  icons.add(
    'import { GiftIcon, ListIcon as Menu } from "@phosphor-icons/react/ssr"',
    "/core/header/mobile-nav-bar.js",
  );
  icons.add(
    'import { GameControllerIcon } from "@phosphor-icons/react/ssr"',
    "/plugin/game.js",
  );
  expect(icons.test(phosphor + "ssr/Gift.es.js")).toBe(true);
  expect(icons.test(phosphor + "defs/List.es.js")).toBe(true);
  expect(icons.test(phosphor + "ssr/GameController.es.js")).toBe(false);
});

it("keeps admin, editor and picker modules out of the public group", () => {
  const icons = createSharedIcons();
  const code = 'import { PencilIcon } from "@phosphor-icons/react/ssr"';
  icons.add(code, "/views/admin/edit.js");
  icons.add(code, "C:\\plugin\\admin\\menu.js");
  icons.add(code, "/editor/toolbar.js");
  icons.add(code, "/profile.js");
  icons.add(
    'import { SunIcon } from "@phosphor-icons/react/ssr"',
    "/admin/theme-options.js",
  );
  expect(icons.test(phosphor + "ssr/Pencil.es.js")).toBe(false);
  expect(icons.test(phosphor + "defs/Sun.es.js")).toBe(false);
  for (const file of ["_index", "_terms", "_group-0"]) {
    expect(icons.test(installed + file + ".js")).toBe(false);
  }
});

it("keeps the API's constants out of the chunks that import the shared helpers", async () => {
  const core = "/node_modules/@vitnode/core/dist/src/";
  const constant = "/node_modules/@vitnode/api/dist/src/features/plugin-id.js";
  const sources = new Map([
    ["/index.js", `import { Menu } from "${core}tanstack/menu.js"; Menu();`],
    [constant, 'export const ID = "@vitnode/features";'],
    [
      core + "lib/features.js",
      `import { ID } from "${constant}"; export const links = () => [ID];`,
    ],
    [
      core + "tanstack/menu.js",
      `import { ID } from "${constant}";
      import { links } from "${core}lib/features.js";
      const all = links();
      export const Menu = () => console.log(ID, all);`,
    ],
  ]);
  const output = await build({
    configFile: false,
    logLevel: "silent",
    publicDir: false,
    plugins: [
      vitNodeClientChunks(),
      {
        name: "fixture",
        enforce: "pre",
        resolveId: id => (sources.has(id) ? id : null),
        load: id => sources.get(id),
      },
    ],
    build: { write: false, rolldownOptions: { input: "/index.js" } },
  });
  const result = Array.isArray(output) ? output[0] : output;
  if (!("output" in result)) throw new Error("Expected a single build");
  const shared = result.output.find(
    file => file.type === "chunk" && file.name === "shared-lib",
  );

  expect(shared?.type === "chunk" && shared.imports).toEqual([]);
  expect(shared?.type === "chunk" && shared.moduleIds).toContain(constant);
});
