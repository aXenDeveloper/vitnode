import { Command, Option } from "commander";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { otherOptions, quickstartText } from "./quickstart.js";

const TEMPLATE = fileURLToPath(
  new URL("../../copy-of-vitnode-app", import.meta.url),
);

describe("quickstartText", () => {
  it("fits where coding agents cut the output of a command", async () => {
    // At 10,000 characters, which also hold what else the command printed.
    expect((await quickstartText(TEMPLATE)).length).toBeLessThan(9750);
  });

  it("leaves no placeholder or marker behind", async () => {
    expect(await quickstartText(TEMPLATE)).not.toMatch(/\{\{|<!--/);
  });
});

describe("otherOptions", () => {
  it("names what the quickstart does not show", () => {
    const program = new Command()
      .option("--title <name>")
      .option("--git")
      .option("--no-git")
      .option("--no-skills")
      .addOption(new Option("--mode <mode>").choices(["one", "two"]))
      .addOption(new Option("--secret").hideHelp());

    expect(otherOptions(program)).toBe(
      "Other options: `--git`, `--no-skills`, `--mode one|two`.",
    );
  });
});
