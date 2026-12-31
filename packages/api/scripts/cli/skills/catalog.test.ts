import { describe, expect, it } from "vitest";

import type { SkillProject } from "./catalog";

import { CLI_CAPABILITIES, commandIdOf } from "../capabilities";
import {
  applicableSkills,
  loadSkillCatalog,
  renderIndexBlock,
  renderSkills,
} from "./catalog";

const catalog = loadSkillCatalog();

const SHAPES: Record<string, SkillProject> = {
  "npm single app": {
    deployTarget: "node",
    mode: "singleApp",
    packageManager: "npm",
    paths: { api: ".", database: ".", web: "." },
    plugins: ["@vitnode/blog"],
    scripts: ["build", "dev", "start"],
    tag: "",
    workspace: false,
  },
  "pnpm Cloudflare workspace": {
    deployTarget: "cloudflare",
    mode: "singleApp",
    packageManager: "pnpm",
    paths: { api: "apps/web", database: "apps/web", web: "apps/web" },
    plugins: [],
    scripts: ["build", "build:plugins", "check:cloudflare", "lint"],
    tag: "@canary",
    workspace: true,
  },
  "Bun split apps": {
    deployTarget: "bun",
    mode: "apiMonorepo",
    packageManager: "bun",
    paths: { api: "apps/api", database: "apps/api", web: "apps/web" },
    plugins: ["@vitnode/blog", "@vitnode/forum"],
    scripts: ["build", "build:plugins", "lint"],
    tag: "@canary",
    workspace: true,
  },
  "Bun API": {
    deployTarget: "bun",
    mode: "onlyApi",
    packageManager: "bun",
    paths: { api: ".", database: ".", web: null },
    plugins: [],
    scripts: ["dev", "start"],
    tag: "@canary",
    workspace: false,
  },
  "yarn, little known": {
    deployTarget: null,
    mode: null,
    packageManager: "yarn",
    paths: { api: null, database: null, web: null },
    plugins: [],
    scripts: [],
    tag: "",
    workspace: false,
  },
};

const renderAll = (project: SkillProject) => {
  const names = applicableSkills(catalog, project).map(({ name }) => name);

  return {
    files: renderSkills(catalog, project, names, ["agents"]),
    index: renderIndexBlock(catalog, project, names, ["agents"]),
    names,
  };
};

describe("the skill catalog", () => {
  it.each(Object.entries(SHAPES))(
    "renders complete, linked skills for: %s",
    (_, project) => {
      const { files, index, names } = renderAll(project);
      const paths = new Set(files.map(({ path }) => path));

      for (const name of names) {
        const skill = files.find(
          ({ path }) => path === `.agents/skills/${name}/SKILL.md`,
        );
        const [, frontmatter = ""] =
          /^---\n([\s\S]+?)\n---\n/.exec(skill?.content ?? "") ?? [];
        expect(frontmatter).toMatch(
          new RegExp(`^name: ${name}\\ndescription: [^\\n]{40,1024}$`),
        );
        expect(index).toContain(`(.agents/skills/${name}/SKILL.md)`);
      }
      for (const { content, path } of files) {
        expect(content, path).not.toMatch(/\{\{|\}\}|\bundefined\b/);
        const folder = path.slice(0, path.lastIndexOf("/"));
        for (const [, link = ""] of content.matchAll(/\]\(([^)]+)\)/g)) {
          expect(paths, `${path} links to ${link}`).toContain(
            `${folder}/${link}`,
          );
        }
      }
    },
  );

  it("offers a skill only where its task is possible", () => {
    const api = renderAll(SHAPES["Bun API"]).names;

    expect(api).toContain("vitnode-database");
    expect(api).not.toContain("vitnode-admincp");
    expect(api).not.toContain("vitnode-create-plugin");
    expect(renderAll(SHAPES["pnpm Cloudflare workspace"]).names).toHaveLength(
      catalog.skills.length,
    );
  });

  it("names only commands this CLI has, and declares each of them", () => {
    for (const { capabilities, name } of catalog.skills) {
      const used = new Set<null | string>();
      for (const template of catalog.templates.get(name)?.values() ?? []) {
        for (const [, line = ""] of template.matchAll(
          /\{\{VITNODE\}\} ([a-z][^`\n]*)/g,
        )) {
          used.add(commandIdOf(line.split(" ")) ?? line);
        }
      }

      for (const id of capabilities) expect(CLI_CAPABILITIES).toContain(id);
      for (const id of used) {
        expect(capabilities, `${name} uses ${String(id)}`).toContain(id);
      }
    }
  });
});
