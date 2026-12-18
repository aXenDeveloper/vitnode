import { expect, it } from "vitest";

import { load, prepare } from "../../components/ui/icon-source";
import { groups, groupSize, names } from "../../icon-data/_index";

it("keeps all generated glyphs in bounded groups", async () => {
  expect(groups.length).toBe(Math.ceil(names.length / groupSize));
  const read = await prepare();
  for (const name of names) {
    expect(read(name)?.name).toBe(name);
  }
});

it("resolves aliases without treating inherited keys as icons", async () => {
  const read = await prepare();
  const house = await load("house");
  expect(house?.name).toBe("house");
  expect(read("home")).toBe(house);
  expect(read("grid-2x-2")).toBeDefined();
  expect(read("grid-2x-2")).toBe(read("grid-2x2"));
  expect(read("constructor")).toBeUndefined();
  expect(await load("__proto__")).toBeUndefined();
});
