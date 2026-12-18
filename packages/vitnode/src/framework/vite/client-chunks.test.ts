import { build } from "vite";
import { expect, it } from "vitest";

import { createSharedIcons, vitNodeClientChunks } from "./client-chunks";

const installed = "/node_modules/@vitnode/core/dist/src/icons/";
const workspace = "/repo/packages/vitnode/dist/src/icons/";

it("keeps lazy controls and picker groups out of the static entry, even when they reuse a shell icon", async () => {
  const sources = new Map([
    [
      "/editor.js",
      `import { groups } from "${installed}_index.js";
      import { terms } from "${installed}_terms.js";
      import { form } from "/node_modules/@base-ui/react/internals/form.js";
      console.log(groups[0](), terms, form);`,
    ],
    [
      "/index.js",
      `import { SpinnerGapIcon as Busy } from "${installed}spinner-gap.js";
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
    [
      installed + "_group-0.js",
      `export { data as i0 } from "${installed}spinner-gap.js";
      export { data as i1 } from "${installed}music-notes.js";`,
    ],
    [
      installed + "_index.js",
      `export const groups = [() => import("${installed}_group-0.js")];`,
    ],
    [installed + "_terms.js", 'export const terms = ["music", "spinner"];'],
    [installed + "music-notes.js", 'export const data = "music";'],
    [
      installed + "spinner-gap.js",
      'export const data = "spinner"; export const SpinnerGapIcon = () => data;',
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
  expect(modules).toContain(installed + "spinner-gap.js");
  expect(modules).toContain("/node_modules/@base-ui/react/button/index.js");
  for (const path of [
    installed + "music-notes.js",
    installed + "_index.js",
    installed + "_terms.js",
    installed + "_group-0.js",
    "/node_modules/@base-ui/react/internals/form.js",
  ]) {
    expect(chunks.some(chunk => chunk.moduleIds.includes(path))).toBe(true);
    expect(modules).not.toContain(path);
  }
});

it("counts distinct consumers across public, source and compiled imports", () => {
  const icons = createSharedIcons();
  const file = installed + "arrow-up.js";
  const code =
    'import { ArrowUpIcon as Up } from "@vitnode/core/icons/arrow-up";';
  icons.add(code, "a");
  icons.add(code, "a");
  icons.add("import { ArrowUpIcon } from '@/icons/arrow-up'", "b");
  icons.add("import type { ArrowUpIcon } from '@/icons/arrow-up'", "types");
  icons.add(
    "import {type ArrowUpIcon} from '@/icons/arrow-up'",
    "inline-types",
  );
  expect(icons.test(file)).toBe(false);

  icons.add('import{ArrowUpIcon as i}from"../../icons/arrow-up.js"', "c");
  expect(icons.test(file)).toBe(true);
  expect(icons.test(file.replaceAll("/", "\\"))).toBe(true);
  expect(icons.test(workspace + "arrow-up.js")).toBe(true);
  expect(icons.test("/repo/packages/vitnode/src/icons/arrow-up.ts")).toBe(true);
  expect(icons.test(file.replace("arrow-up", "x"))).toBe(false);
  expect(icons.test(file.replace("@vitnode/core", "another-package"))).toBe(
    false,
  );
  expect(createSharedIcons().test(file)).toBe(false);
});

it("groups the public menu's icons without promoting other single imports", () => {
  const icons = createSharedIcons();
  icons.add(
    'import { GiftIcon } from "../icons/gift.js"',
    "/core/lib/navigation-icons.js",
  );
  icons.add(
    'import { GameControllerIcon } from "@vitnode/core/icons/game-controller"',
    "/plugin/game.js",
  );
  expect(icons.test(workspace + "gift.js")).toBe(true);
  expect(icons.test(workspace + "game-controller.js")).toBe(false);
});

it("keeps icons used mostly by admin and editor tools out of the public group", () => {
  const icons = createSharedIcons();
  const code = 'import { PencilIcon } from "@vitnode/core/icons/pencil"';
  icons.add(code, "/views/admin/edit.js");
  icons.add(code, "C:\\plugin\\admin\\menu.js");
  icons.add(code, "/editor/toolbar.js");
  icons.add(code, "/profile.js");
  expect(icons.test(installed + "pencil.js")).toBe(false);
});

it("groups the shell's single-use icons without dragging in admin menus or picker metadata", () => {
  const icons = createSharedIcons();
  icons.add(
    `import { ListIcon as Menu } from "@/icons/list";
     import { groups } from "@/icons/_index";
     import { terms } from "@/icons/_terms";
     import { i0 } from "@/icons/_group-0";`,
    "/layout/mobile-nav-bar.tsx",
  );
  icons.add('import { SunIcon } from "@/icons/sun"', "/admin/theme-options.js");
  expect(icons.test(installed + "list.js")).toBe(true);
  for (const file of ["sun", "_index", "_terms", "_group-0"]) {
    expect(icons.test(installed + file + ".js")).toBe(false);
  }
});
