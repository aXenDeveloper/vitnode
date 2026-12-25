import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { SkillProject, SkillTarget } from "./project.js";

import {
  isKnownFact,
  SKILL_FOLDERS,
  skillFacts,
  skillVariables,
} from "./project.js";

export interface SkillDefinition {
  /** CLI commands its steps use, by id, e.g. `db.status`. */
  capabilities: readonly string[];
  /** Its folder, and the `name` of its frontmatter. */
  name: string;
  /** Facts about the project it needs. Empty: every project. */
  requires: readonly string[];
  /** One line of the index in AGENTS.md. */
  summary: string;
}

export interface SkillCatalog {
  skills: readonly SkillDefinition[];
  /** Templates by skill name, then by path inside the skill's folder. */
  templates: ReadonlyMap<string, ReadonlyMap<string, string>>;
  /** Raised whenever a skill's content or the list of skills changes. */
  version: number;
}

export interface RenderedFile {
  content: string;
  /** Relative to the project root, with forward slashes. */
  path: string;
  skill: string;
}

const readTemplates = (dir: string, prefix = ""): [string, string][] =>
  readdirSync(join(dir, prefix), { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap(entry => {
      const path = `${prefix}${entry.name}`;

      return entry.isDirectory()
        ? readTemplates(dir, `${path}/`)
        : [[path, readFileSync(join(dir, path), "utf8")]];
    });

/** Reads the catalog a package ships: `catalog.json` and a folder per skill. */
export const readSkillCatalog = (dir: string): SkillCatalog => {
  const { catalogVersion, skills } = JSON.parse(
    readFileSync(join(dir, "catalog.json"), "utf8"),
  ) as { catalogVersion: number; skills: SkillDefinition[] };

  return {
    skills,
    templates: new Map(
      skills.map(({ name }) => [name, new Map(readTemplates(join(dir, name)))]),
    ),
    version: catalogVersion,
  };
};

/** Counts the steps of every numbered list from 1 again. */
const renumber = (lines: readonly string[]): string[] => {
  let fenced = false;
  let step = 0;

  return lines.map(line => {
    if (line.startsWith("```")) fenced = !fenced;
    if (fenced || line === "" || line.startsWith(" ")) return line;
    const item = /^\d+\. /.exec(line);
    step = item === null ? 0 : step + 1;

    return item === null
      ? line
      : `${String(step)}. ${line.slice(item[0].length)}`;
  });
};

/**
 * Pads tables the way Prettier and Oxfmt do. Formatting the project would
 * otherwise turn every skill with a table into a local edit.
 */
const alignTables = (lines: readonly string[]): string[] => {
  const cellsOf = (line: string) =>
    line
      .slice(1, -1)
      .split("|")
      .map(cell => cell.trim());
  const out: string[] = [];

  for (let start = 0; start < lines.length; start += 1) {
    if (!lines[start]?.startsWith("|")) {
      out.push(lines[start] ?? "");
      continue;
    }
    let end = start;
    while (lines[end]?.startsWith("|")) end += 1;
    const rows = lines.slice(start, end).map(cellsOf);
    const widths = (rows[0] ?? []).map((_, column) =>
      Math.max(
        ...rows.map((row, index) =>
          index === 1 ? 3 : (row[column]?.length ?? 0),
        ),
      ),
    );
    out.push(
      ...rows.map(
        (row, index) =>
          `| ${widths
            .map((width, column) =>
              index === 1
                ? "-".repeat(width)
                : (row[column] ?? "").padEnd(width),
            )
            .join(" | ")} |`,
      ),
    );
    start = end - 1;
  }

  return out;
};

/**
 * Fills a template in. `{{NAME}}` is a variable; `{{#if web}}`, `{{#if !web}}`
 * and `{{/if}}` stand on their own lines and nest.
 */
export const renderTemplate = (
  template: string,
  project: SkillProject,
): string => {
  const facts = skillFacts(project);
  const variables = skillVariables(project);
  const open: boolean[] = [];
  const lines: string[] = [];

  for (const line of template.replaceAll("\r\n", "\n").split("\n")) {
    const condition = /^\{\{#if (!?)(\S+)\}\}$/.exec(line);
    if (condition !== null) {
      const [, not, fact = ""] = condition;
      if (!isKnownFact(fact)) throw new Error(`Unknown skill fact "${fact}".`);
      open.push(facts.has(fact) !== (not === "!"));
      continue;
    }
    if (line === "{{/if}}") {
      if (open.pop() === undefined) throw new Error("Unmatched {{/if}}.");
      continue;
    }
    if (open.includes(false)) continue;
    lines.push(
      line.replaceAll(/\{\{([A-Z_]+)\}\}/g, (_, name: string) => {
        const value = variables[name];
        if (value === undefined) {
          throw new Error(`Unknown skill variable "${name}".`);
        }

        return value;
      }),
    );
  }
  if (open.length > 0) throw new Error("Unclosed {{#if}}.");

  // What a skipped block leaves behind: blank lines and missing steps.
  return alignTables(renumber(lines))
    .join("\n")
    .replaceAll(/\n{3,}/g, "\n\n");
};

/** The skill's unmet requirements in this project. Empty: it applies. */
export const missingRequirements = (
  { requires }: SkillDefinition,
  project: SkillProject,
): string[] => {
  const facts = skillFacts(project);

  return requires.filter(fact => !facts.has(fact));
};

export const applicableSkills = (
  catalog: SkillCatalog,
  project: SkillProject,
): SkillDefinition[] =>
  catalog.skills.filter(
    skill => missingRequirements(skill, project).length === 0,
  );

/** The files of the given skills, the same content for every target. */
export const renderSkills = (
  catalog: SkillCatalog,
  project: SkillProject,
  names: readonly string[],
  targets: readonly SkillTarget[],
): RenderedFile[] =>
  names.flatMap(skill =>
    [...(catalog.templates.get(skill) ?? [])].flatMap(([path, template]) => {
      const content = renderTemplate(template, project);

      return targets.map(target => ({
        content,
        path: `${SKILL_FOLDERS[target]}/${skill}/${path}`,
        skill,
      }));
    }),
  );
