import { describe, expect, it } from "vitest";

import { runCli } from "../index";
import { createFakeRuntime } from "../testing";
import { CODEMODS, findCodemod } from "./codemods";

const i18nCheck = findCodemod("i18n-check-script", "2.0.0", CODEMODS);
if (i18nCheck === null) throw new Error("The codemod is gone.");

describe("i18n-check-script", () => {
  it("changes one value and keeps the rest of an edited file", () => {
    const source = [
      "{",
      '\t"scripts": {',
      '\t\t"check:texts": "vitnode i18n:check" ,',
      '\t\t"db:migrate": "vitnode migrate",',
      '\t\t"lint": "vitnode i18n:check --ci",',
      '\t\t"note": "run vitnode i18n:check"',
      "\t},",
      '\t"description": "vitnode i18n:check"',
      "}",
    ].join("\r\n");
    const next = i18nCheck.rewrite("package.json", source);

    expect(next).toBe(
      source.replace(
        '"check:texts": "vitnode i18n:check"',
        '"check:texts": "vitnode i18n check"',
      ),
    );
    expect(i18nCheck.rewrite("package.json", next)).toBe(next);
    expect(i18nCheck.leftAlone("package.json", next)).toHaveLength(2);
  });

  it("is confirmed by this CLI, and not by one without the command", async () => {
    const ask = async (args: readonly string[]) => {
      const runtime = createFakeRuntime({ cwd: "/" });
      await runCli([...args], runtime);

      return runtime.output();
    };

    expect(await i18nCheck.confirm(ask)).toBeNull();
    expect(
      await i18nCheck.confirm(async args =>
        ask(args.map(argument => (argument === "check" ? "gone" : argument))),
      ),
    ).toContain("vitnode i18n check");
  });
});
