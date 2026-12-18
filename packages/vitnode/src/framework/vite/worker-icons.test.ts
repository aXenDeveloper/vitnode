import { expect, it } from "vitest";

import type * as IconSource from "../../components/ui/icon-source";

import { groupIconImports, workerIconSource } from "./worker-icons";

it("keeps aliases in the same lazy group across a group boundary", () => {
  const icons = Array.from(
    { length: 130 },
    (_, i) => `import('./icons/i${i}.mjs')`,
  );
  const { groups, code } = groupIconImports(
    [...icons, icons[0]].join("\n"),
    "/icons",
  );
  const loaders = code.split("\n").slice(groups.size);
  expect(code.match(/import\(/g)).toHaveLength(groups.size);
  expect(loaders.at(-1)).toBe(loaders[0]);
  expect(groups.size).toBeGreaterThan(1);
  expect([...groups.values()].flat()).toHaveLength(icons.length);
});

it("serves the same data to SSR and individual loads without treating inherited keys as icons", async () => {
  const code = await workerIconSource();
  const url =
    "data:text/javascript;base64," + Buffer.from(code).toString("base64");
  const source: typeof IconSource = await import(url);
  const read = await source.prepare();
  const house = await source.load("house");
  expect(house?.name).toBe("house");
  expect(read("home")).toBe(house);
  expect(read("grid-2x-2")).toBe(read("grid-2x2"));
  expect(read("constructor")).toBeUndefined();
  expect(await source.load("__proto__")).toBeUndefined();
});
