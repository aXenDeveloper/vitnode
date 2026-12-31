import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { offenders } from "@/tests/import-graph";

const here = dirname(fileURLToPath(import.meta.url));

describe("the engine's server half and the browser editor stay apart", () => {
  it("never reaches `@vitnode/core`, where the editor lives", () => {
    expect(
      offenders(join(here, "server", "index.ts"), ["@vitnode/core"]),
    ).toStrictEqual([]);
  });
});
