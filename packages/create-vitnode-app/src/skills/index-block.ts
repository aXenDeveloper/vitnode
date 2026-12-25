import type { SkillCatalog } from "./catalog.js";
import type { SkillProject, SkillTarget } from "./project.js";

import { SKILL_FOLDERS, skillVariables } from "./project.js";

export const BLOCK_START = "<!-- vitnode:skills:start -->";
export const BLOCK_END = "<!-- vitnode:skills:end -->";

/**
 * The part of an instruction file VitNode owns: which skills there are and
 * where. It also works for an agent that cannot load skills by itself.
 */
export const renderIndexBlock = (
  catalog: SkillCatalog,
  project: SkillProject,
  names: readonly string[],
  targets: readonly SkillTarget[],
): string => {
  const { APP, VITNODE } = skillVariables(project);
  const [folder, ...copies] = targets.map(target => SKILL_FOLDERS[target]);

  return [
    BLOCK_START,
    "",
    "## Project skills",
    "",
    "Step-by-step guides for common VitNode tasks. When a task matches one, read its `SKILL.md` first and follow it. If your tool doesn't load skills, open the file yourself.",
    "",
    ...catalog.skills
      .filter(({ name }) => names.includes(name))
      .map(
        ({ name, summary }) =>
          `- [${name}](${folder ?? ""}/${name}/SKILL.md): ${summary}`,
      ),
    "",
    `VitNode manages this section and the skill files${
      copies.length === 0
        ? ""
        : `, with identical copies in ${copies.map(copy => `\`${copy}/\``).join(", ")}`
    }. To refresh them, run \`${VITNODE ?? ""} skills update\` in ${APP ?? ""}. Write your own instructions outside this section.`,
    "",
    BLOCK_END,
  ].join("\n");
};

export type IndexBlock =
  | { block: null; kind: "absent" }
  | { block: string; end: number; kind: "present"; start: number }
  | { kind: "ambiguous" };

const occurrences = (content: string, marker: string): number =>
  content.split(marker).length - 1;

/** Finds the block by its markers, which must appear once each, in order. */
export const findIndexBlock = (content: string): IndexBlock => {
  const starts = occurrences(content, BLOCK_START);
  const ends = occurrences(content, BLOCK_END);
  if (starts === 0 && ends === 0) return { block: null, kind: "absent" };
  const start = content.indexOf(BLOCK_START);
  const end = content.indexOf(BLOCK_END) + BLOCK_END.length;
  if (starts !== 1 || ends !== 1 || end < start) return { kind: "ambiguous" };

  return { block: content.slice(start, end), end, kind: "present", start };
};

/**
 * Puts the block into an instruction file: over the old one, or at the end.
 * Everything else, line endings included, stays as it is.
 */
export const withIndexBlock = (content: string, block: string): string => {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const text = block.replaceAll("\n", eol);
  const found = findIndexBlock(content);
  if (found.kind === "present") {
    return `${content.slice(0, found.start)}${text}${content.slice(found.end)}`;
  }
  if (found.kind === "ambiguous") {
    throw new Error("The skill index markers are ambiguous.");
  }
  if (content.trim() === "") return `${text}${eol}`;

  return `${content}${content.endsWith("\n") ? "" : eol}${eol}${text}${eol}`;
};
