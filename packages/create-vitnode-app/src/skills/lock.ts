import { createHash } from "node:crypto";

import type { SkillTarget } from "./project.js";

export const SKILLS_LOCK_PATH = ".vitnode/skills.lock.json";
export const SKILLS_LOCK_VERSION = 1;

/**
 * What VitNode wrote, committed with the project. A digest is of the content
 * as VitNode rendered it, so comparing the file and a new rendering with it
 * tells a local edit from an outdated copy.
 */
export interface SkillsLock {
  catalogVersion: number;
  /** Digests by path relative to the project root. */
  files: Record<string, string>;
  /** The instruction file that holds the index, and the block's digest. */
  instructions: null | { digest: string; path: "AGENTS.md" | "CLAUDE.md" };
  lockVersion: typeof SKILLS_LOCK_VERSION;
  skills: string[];
  /** The package version that rendered the files. */
  source: string;
  targets: SkillTarget[];
}

/** Line endings are left out: Git may check a file out with others. */
export const digestOf = (content: string): string =>
  `sha256-${createHash("sha256").update(content.replaceAll("\r\n", "\n")).digest("hex")}`;

/** A list on one line when it fits, as formatters write it. */
const inlineLists = (json: string): string =>
  json.replaceAll(
    /^( +"\w+": )\[([^[\]]*)\](,?)$/gm,
    (all: string, key: string, items: string, comma: string) => {
      const line = `${key}[${items
        .trim()
        .replaceAll(/\s*\n\s*/g, " ")}]${comma}`;

      return line.length <= 80 ? line : all;
    },
  );

/**
 * The same lock always gives the same bytes, and the ones a formatter would
 * keep: a project's format check covers this file too.
 */
export const serializeLock = (lock: SkillsLock): string => {
  const { catalogVersion, files, instructions, skills, source, targets } = lock;

  return `${inlineLists(
    JSON.stringify(
      {
        lockVersion: SKILLS_LOCK_VERSION,
        catalogVersion,
        source,
        targets: [...targets].sort(),
        skills: [...skills].sort(),
        instructions:
          instructions === null
            ? null
            : { path: instructions.path, digest: instructions.digest },
        files: Object.fromEntries(
          Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)),
        ),
      },
      null,
      2,
    ),
  )}\n`;
};
