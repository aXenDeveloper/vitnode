import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { reachedFiles, runtimeImports } from "@/tests/import-graph";

const here = dirname(fileURLToPath(import.meta.url));
const srcRoot = resolve(here, "../../../../..");

const SHARED = {
  content: join(here, "user-header-content.tsx"),
  /** The language submenu the user menu renders through its slot. */
  languageSwitcher: join(
    srcRoot,
    "components/switchers/langs/language-switcher-menu.tsx",
  ),
  model: join(here, "user-header-model.ts"),
  /** The theme submenu, rendered directly. */
  themeSwitcher: join(
    srcRoot,
    "components/switchers/themes/theme-switcher-menu.tsx",
  ),
};

const sharedEntries = Object.entries(SHARED).map(([name, path]) => ({
  name,
  path,
}));

describe("the shared user header", () => {
  it.each(sharedEntries)(
    "$name never reaches a server-only module",
    ({ path }) => {
      expect(
        reachedFiles(path).filter(file => /\.server\.tsx?$/.test(file)),
      ).toEqual([]);
      expect(runtimeImports(path).some(one => one.includes(".server"))).toBe(
        false,
      );
    },
  );

  it("never reaches the session read either", () => {
    // Importing a session read here would add a second source of truth beside
    // the app's canonical session query.
    expect(reachedFiles(SHARED.content)).not.toContain(
      "tanstack/auth/session-query.ts",
    );
  });
});
