import { describe, expect, it } from "vitest";

import { nextSteps } from "./next-steps.js";

const options = {
  databaseUrl: "postgresql://localhost/db",
  dockerCommand: "bun run docker:dev",
  envFile: "`.env`",
  folder: "",
  install: undefined,
  plugins: ["blog"] as const,
  start: "`./start.sh`",
  url: "http://localhost:3000",
  vitnode: "bun run vitnode",
};
const picture = ".vitnode/check/pages.png";

describe("nextSteps", () => {
  it("points to the picture when the site was checked", () => {
    expect(nextSteps({ ...options, checked: { ok: true, picture } })).toBe(
      `
Look at ${picture}. \`./start.sh\` serves http://localhost:3000.
AGENTS.md repeats the guide of --help.`,
    );
  });

  it("asks for another check only after problems", () => {
    expect(
      nextSteps({ ...options, checked: { ok: false, picture }, folder: "app" }),
    ).toBe(
      `
cd app
Fix what is wrong above, then run bun run vitnode check. \`./start.sh\` serves http://localhost:3000.
AGENTS.md repeats the guide of --help.`,
    );
  });

  it("lists what is left when nothing was checked", () => {
    const text = nextSteps({
      ...options,
      databaseUrl: undefined,
      install: "bun install",
    });

    expect(text).toContain("Do first:\n  bun install\n  Set POSTGRES_URL");
    expect(text).toContain("`bun run vitnode check`");
  });
});
