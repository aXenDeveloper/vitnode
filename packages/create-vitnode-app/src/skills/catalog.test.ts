import { describe, expect, it } from "vitest";

import type { SkillProject } from "./project.js";

import { renderTemplate } from "./catalog.js";
import {
  BLOCK_END,
  BLOCK_START,
  findIndexBlock,
  withIndexBlock,
} from "./index-block.js";

const project: SkillProject = {
  deployTarget: "cloudflare",
  mode: "singleApp",
  packageManager: "pnpm",
  paths: { api: "apps/web", database: "apps/web", web: "apps/web" },
  plugins: [],
  scripts: ["build", "build:plugins"],
  tag: "@canary",
  workspace: true,
};

const render = (lines: string[], changes: Partial<SkillProject> = {}) =>
  renderTemplate(lines.join("\n"), { ...project, ...changes });

describe("renderTemplate", () => {
  it("fills in the project's own commands and folders", () => {
    expect(
      render(["`{{VITNODE}} doctor` in {{APP}}, then `{{RUN}} build`."]),
    ).toBe("`pnpm vitnode doctor` in `apps/web`, then `pnpm build`.");
    expect(
      render(["{{VITNODE}} in {{APP}}"], {
        packageManager: null,
        paths: { api: ".", database: ".", web: null },
      }),
    ).toBe("npx vitnode in the project root");
  });

  it("keeps the blocks that apply and counts the remaining steps again", () => {
    expect(
      render([
        "1. First",
        "{{#if script:lint}}",
        "2. Lint",
        "{{/if}}",
        "{{#if workspace}}",
        "{{#if !deploy:bun}}",
        "3. Third",
        "{{/if}}",
        "{{/if}}",
        "",
        "{{#if deploy:bun}}",
        "Bun",
        "{{/if}}",
        "",
        "Text",
        "",
        "4. New list",
      ]),
    ).toBe("1. First\n2. Third\n\nText\n\n1. New list");
  });

  it("aligns tables, so formatting the project is not a local edit", () => {
    expect(
      render(["| A | Long header |", "| --- | --- |", "| `{{RUN}}` | b |"]),
    ).toBe(
      "| A      | Long header |\n| ------ | ----------- |\n| `pnpm` | b           |",
    );
  });

  it.each([
    ["an unknown variable", ["{{NOPE}}"]],
    ["an unknown fact", ["{{#if nope}}", "{{/if}}"]],
    ["an open block", ["{{#if web}}"]],
    ["a stray end", ["{{/if}}"]],
  ])("rejects %s", (_, lines) => {
    expect(() => render(lines)).toThrow();
  });
});

describe("withIndexBlock", () => {
  const block = `${BLOCK_START}\nnew\n${BLOCK_END}`;

  it("replaces only its own section and keeps the line endings", () => {
    const content = `# Mine\r\n\r\n${BLOCK_START}\r\nold\r\n${BLOCK_END}\r\n\r\nAlso mine`;

    expect(withIndexBlock(content, block)).toBe(
      `# Mine\r\n\r\n${BLOCK_START}\r\nnew\r\n${BLOCK_END}\r\n\r\nAlso mine`,
    );
  });

  it.each([
    ["", `${block}\n`],
    ["# Mine", `# Mine\n\n${block}\n`],
    ["# Mine\n", `# Mine\n\n${block}\n`],
  ])("appends it to %j", (content, expected) => {
    expect(withIndexBlock(content, block)).toBe(expected);
  });

  it.each([BLOCK_START, `${BLOCK_END}\n${BLOCK_START}`, `${block}\n${block}`])(
    "finds no single section in %j",
    content => {
      expect(findIndexBlock(content).kind).toBe("ambiguous");
      expect(() => withIndexBlock(content, block)).toThrow();
    },
  );
});
