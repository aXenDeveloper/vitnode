import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { reachedFiles, runtimeImports } from "@/tests/import-graph";

const here = dirname(fileURLToPath(import.meta.url));

const SHARED_ENTRY = join(here, "layout-content.tsx");

describe("the shared main shell", () => {
  it("never reaches a server-only module", () => {
    expect(
      reachedFiles(SHARED_ENTRY).filter(file => /\.server\.tsx?$/.test(file)),
    ).toEqual([]);
    expect(
      runtimeImports(SHARED_ENTRY).some(one => one.includes(".server")),
    ).toBe(false);
  });
});
