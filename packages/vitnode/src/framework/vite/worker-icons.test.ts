import { expect, it } from "vitest";

import { groupIconImports } from "./worker-icons";

it("keeps aliases in the same lazy group across a group boundary", () => {
  const icons = Array.from(
    { length: 130 },
    (_, i) => `import('./icons/i${i}.mjs')`,
  );
  const { groups, code } = groupIconImports(
    [...icons, icons[0]].join("\n"),
    "/icons",
  );
  const loaders = code.split("\n");
  expect(loaders.at(-1)).toBe(loaders[0]);
  expect(groups.size).toBeGreaterThan(1);
  expect([...groups.values()].flat()).toHaveLength(icons.length);
});
