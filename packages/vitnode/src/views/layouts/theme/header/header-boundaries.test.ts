import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  offenders,
  reachedFiles,
  runtimeImports,
  SRC_ROOT,
} from "@/tests/import-graph";

const here = dirname(fileURLToPath(import.meta.url));

const SHARED = {
  header: join(here, "header-content.tsx"),
};

const sharedEntries = Object.entries(SHARED).map(([name, path]) => ({
  name,
  path,
}));

describe("the shared header", () => {
  it.each(sharedEntries)(
    "$name never reaches a server-only module",
    ({ path }) => {
      // Importing one pulls the fetcher and the whole API module graph behind
      // it. The header's one mutation - sign-out - lives in the user slot,
      // which is a prop.
      expect(
        reachedFiles(path).filter(file => /\.server\.tsx?$/.test(file)),
      ).toEqual([]);
      expect(runtimeImports(path).some(one => one.includes(".server"))).toBe(
        false,
      );
    },
  );
});

it("keeps the mobile drawers out of the initial header", () => {
  expect(
    offenders(
      join(SRC_ROOT, "tanstack/layout/header.tsx"),
      ["@base-ui/react/drawer"],
      SRC_ROOT,
      { dynamic: false },
    ),
  ).toEqual([]);
});
