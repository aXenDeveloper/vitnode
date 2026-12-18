import { build } from "vite";
import { expect, it } from "vitest";

import { createSharedIcons, vitNodeClientChunks } from "./client-chunks";

it("keeps lazy controls and picker icons out of the static entry, even through a barrel", async () => {
  const sources = new Map([
    [
      "/editor.js",
      `import { Music } from "/node_modules/lucide-react/index.js";
      import { form } from "/node_modules/@base-ui/react/internals/form.js";
      console.log(Music, form);`,
    ],
    [
      "/index.js",
      `import { Busy } from "/node_modules/lucide-react/index.js";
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
    ["/node_modules/lucide-react/icons/loader.js", 'export default "loader";'],
    ["/node_modules/lucide-react/icons/music.js", 'export default "music";'],
    [
      "/node_modules/lucide-react/index.js",
      `export { default as Busy } from "/node_modules/lucide-react/icons/loader.js";
      export { default as Music } from "/node_modules/lucide-react/icons/music.js";`,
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
  expect(modules).toContain("/node_modules/lucide-react/icons/loader.js");
  expect(modules).toContain("/node_modules/@base-ui/react/button/index.js");
  for (const path of [
    "/node_modules/lucide-react/icons/music.js",
    "/node_modules/@base-ui/react/internals/form.js",
  ]) {
    expect(chunks.some(chunk => chunk.moduleIds.includes(path))).toBe(true);
    expect(modules).not.toContain(path);
  }
});

it("groups aliases from distinct consumers and keeps picker-only icons lazy", () => {
  const icons = createSharedIcons();
  const file = "/node_modules/lucide-react/dist/esm/icons/arrow-up.mjs";
  const code = 'import { ArrowUpIcon as Up, ArrowUp } from "lucide-react";';
  icons.add(code, "a");
  icons.add(code, "a");
  icons.add("import { ArrowUp } from 'lucide-react'", "b");
  icons.add("import type { ArrowUp } from 'lucide-react'", "types");
  expect(icons.test(file)).toBe(false);

  icons.add('import {\n  ArrowUpIcon, XIcon\n} from "lucide-react"', "c");
  expect(icons.test(file)).toBe(true);
  expect(icons.test(file.replaceAll("/", "\\"))).toBe(true);
  expect(icons.test(file.replace("arrow-up", "x"))).toBe(false);
  expect(icons.test(file.replace("lucide-react", "another-package"))).toBe(
    false,
  );
  expect(createSharedIcons().test(file)).toBe(false);
});

it("groups the public menu's icons without promoting other single imports", () => {
  const icons = createSharedIcons();
  icons.add(
    'import { GiftIcon } from "lucide-react"',
    "/core/lib/navigation-icons.js",
  );
  icons.add('import { Gamepad2Icon } from "lucide-react"', "/plugin/game.js");
  const dir = "/lucide-react/dist/esm/icons/";
  expect(icons.test(dir + "gift.mjs")).toBe(true);
  expect(icons.test(dir + "gamepad-2.mjs")).toBe(false);
});

it("keeps icons used mostly by admin and editor tools out of the public group", () => {
  const icons = createSharedIcons();
  const code = 'import { PencilIcon } from "lucide-react"';
  icons.add(code, "/views/admin/edit.js");
  icons.add(code, "C:\\plugin\\admin\\menu.js");
  icons.add(code, "/editor/toolbar.js");
  icons.add(code, "/profile.js");
  expect(icons.test("/lucide-react/dist/esm/icons/pencil.mjs")).toBe(false);
});

it("groups the shell's single-use icons without dragging in admin menus", () => {
  const icons = createSharedIcons();
  icons.add(
    'import { MenuIcon } from "lucide-react"',
    "/layout/mobile-nav-bar.js",
  );
  icons.add(
    'import { SunIcon } from "lucide-react"',
    "/admin/theme-options.js",
  );
  const dir = "/lucide-react/dist/esm/icons/";
  expect(icons.test(dir + "menu.mjs")).toBe(true);
  expect(icons.test(dir + "sun.mjs")).toBe(false);
});

it("groups renamed shell icons without pulling other barrel exports into the entry", () => {
  const icons = createSharedIcons();
  const dir = "/lucide-react/dist/esm/";
  icons.add(
    'import { Loader2Icon as Busy } from "lucide-react"',
    "/ui/sonner.js",
  );
  icons.add(
    `export { default as Loader2Icon, default as LoaderCircle } from './icons/loader-circle.mjs';
     export { default as MusicIcon } from './icons/eighth-notes.mjs';`,
    dir + "lucide-react.mjs",
  );
  expect(icons.test(dir + "icons/loader-circle.mjs")).toBe(true);
  expect(icons.test(dir + "icons/eighth-notes.mjs")).toBe(false);
  icons.add(
    'import { MusicIcon } from "lucide-react"',
    "/lib/navigation-icons.js",
  );
  expect(icons.test(dir + "icons/eighth-notes.mjs")).toBe(true);
});
