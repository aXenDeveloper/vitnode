import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { FileChange } from "../generate/plan";
import type {
  SkillCatalog,
  SkillProject,
  SkillsLock,
  SkillTarget,
} from "./catalog";

import {
  applicableSkills,
  digestOf,
  findIndexBlock,
  renderIndexBlock,
  renderSkills,
  serializeLock,
  SKILL_FOLDERS,
  SKILLS_LOCK_PATH,
  SKILLS_LOCK_VERSION,
  withIndexBlock,
} from "./catalog";
import { assertInsideProject } from "./lock-file";

/**
 * A managed file compared three ways: what VitNode wrote last (the lock), what
 * is on disk, and what this CLI would write now.
 *
 * - `missing`: not on disk.
 * - `unchanged`: on disk as this CLI would write it.
 * - `outdated`: as VitNode wrote it, but this CLI writes something else.
 * - `modified`: edited here, and this CLI has nothing newer.
 * - `conflicted`: edited here, and this CLI has something newer.
 * - `unmanaged`: a file VitNode never wrote is in the way.
 * - `retired`: VitNode wrote it once, and has no such file for this project now.
 */
export type SkillFileState =
  | "conflicted"
  | "missing"
  | "modified"
  | "outdated"
  | "retired"
  | "unchanged"
  | "unmanaged";

export interface SkillFile {
  /** Text on disk, `null` when there is none. For an index, only its block. */
  current: null | string;
  /** Text this CLI would write, `null` for a retired file. */
  next: null | string;
  path: string;
  /** `null` for the index in AGENTS.md or CLAUDE.md. */
  skill: null | string;
  state: SkillFileState;
}

export interface SkillSelection {
  skills: readonly string[];
  targets: readonly SkillTarget[];
}

export interface SkillsInspection {
  files: SkillFile[];
  /** Where the index is, or would go. */
  instructionsPath: "AGENTS.md" | "CLAUDE.md";
}

const normalize = (text: string) => text.replaceAll("\r\n", "\n");

const read = (root: string, path: string): null | string => {
  assertInsideProject(root, path);
  const file = join(root, path);

  return existsSync(file) ? readFileSync(file, "utf8") : null;
};

const stateOf = (
  base: string | undefined,
  current: null | string,
  next: string,
): SkillFileState => {
  if (current === null) return "missing";
  if (normalize(current) === next) return "unchanged";
  if (base === undefined) return "unmanaged";
  if (digestOf(current) === base) return "outdated";

  return digestOf(next) === base ? "modified" : "conflicted";
};

/**
 * AGENTS.md, which agents read and CLAUDE.md imports. Only a project that uses
 * nothing but Claude Code, and whose CLAUDE.md stands alone, gets it there.
 */
const instructionsPathOf = (
  root: string,
  lock: null | SkillsLock,
  targets: readonly SkillTarget[],
): "AGENTS.md" | "CLAUDE.md" => {
  if (lock?.instructions != null) return lock.instructions.path;
  if (targets.includes("agents") || existsSync(join(root, "AGENTS.md"))) {
    return "AGENTS.md";
  }

  return "CLAUDE.md";
};

/** Compares the selection with the project. Reads only. */
export const inspectSkills = ({
  catalog,
  lock,
  project,
  root,
  selection,
}: {
  catalog: SkillCatalog;
  lock: null | SkillsLock;
  project: SkillProject;
  root: string;
  selection: SkillSelection;
}): SkillsInspection => {
  const applicable = applicableSkills(catalog, project).map(({ name }) => name);
  const skills = applicable.filter(name => selection.skills.includes(name));
  const rendered = renderSkills(catalog, project, skills, selection.targets);
  const instructionsPath = instructionsPathOf(root, lock, selection.targets);

  const files: SkillFile[] = rendered.map(({ content, path, skill }) => {
    const current = read(root, path);

    return {
      current,
      next: content,
      path,
      skill,
      state: stateOf(lock?.files[path], current, content),
    };
  });

  const known = new Set(files.map(({ path }) => path));
  for (const path of Object.keys(lock?.files ?? {})) {
    if (known.has(path)) continue;
    const current = read(root, path);
    if (current === null) continue;
    files.push({
      current,
      next: null,
      path,
      skill: path.split("/")[2] ?? null,
      state: "retired",
    });
  }

  if (skills.length > 0) {
    const next = renderIndexBlock(catalog, project, skills, selection.targets);
    const found = findIndexBlock(read(root, instructionsPath) ?? "");
    const current = found.kind === "present" ? found.block : null;
    files.push({
      current,
      next,
      path: instructionsPath,
      skill: null,
      state:
        found.kind === "ambiguous"
          ? "unmanaged"
          : stateOf(lock?.instructions?.digest, current, next),
    });
  }

  return {
    files: files.sort((a, b) => (a.path < b.path ? -1 : 1)),
    instructionsPath,
  };
};

export const isBlocked = ({ state }: SkillFile): boolean =>
  state === "conflicted" || state === "unmanaged";

/** Files whose state says the project and this CLI disagree. */
export const isDrift = (file: SkillFile): boolean =>
  isBlocked(file) || file.state === "missing" || file.state === "outdated";

export interface SkillsPlan {
  blocked: SkillFile[];
  /** Every write, the lock included. Empty: nothing to do. */
  changes: FileChange[];
}

/**
 * The writes that bring the selection up to date. One blocked file stops all
 * of them: the caller checks `blocked` before it applies `changes`.
 *
 * `keepLocal` names blocked files a person has merged. Their content stays,
 * and the lock records that it is a local edit of this CLI's version.
 */
export const planSkills = ({
  catalog,
  inspection: { files, instructionsPath },
  keepLocal = [],
  lock,
  root,
  selection,
  source,
  writes,
}: {
  catalog: SkillCatalog;
  inspection: SkillsInspection;
  keepLocal?: readonly string[];
  lock: null | SkillsLock;
  root: string;
  selection: SkillSelection;
  source: string;
  /** Which of the files may be written. */
  writes: (file: SkillFile) => boolean;
}): SkillsPlan => {
  const blocked = files.filter(
    file =>
      isBlocked(file) &&
      // An index with broken markers has no text to keep.
      (file.current === null || !keepLocal.includes(file.path)) &&
      writes(file),
  );
  const changes: FileChange[] = [];
  let upToDate = true;
  let adopted = false;
  const digests: Record<string, string> = {};
  let instructions = lock?.instructions ?? null;

  for (const file of files) {
    const { current, next, path, skill, state } = file;
    const base =
      skill === null ? lock?.instructions?.digest : lock?.files[path];
    const write =
      next !== null &&
      (state === "missing" || state === "outdated") &&
      writes(file);
    if (write) {
      const before = skill === null ? read(root, path) : current;
      changes.push({
        after:
          skill === null
            ? withIndexBlock(before ?? "", next)
            : before?.includes("\r\n") === true
              ? next.replaceAll("\n", "\r\n")
              : next,
        before,
        kind: before === null ? "create" : "update",
        path,
        reasons: [skill ?? "the list of skills"],
      });
    }
    if (!write && isDrift(file) && !keepLocal.includes(path)) upToDate = false;
    const accepted =
      next !== null &&
      (write ||
        state === "unchanged" ||
        (isBlocked(file) && keepLocal.includes(path)));
    const digest = accepted ? digestOf(next) : base;
    if (digest === undefined) continue;
    if (digest !== base) adopted = true;
    if (skill === null) instructions = { digest, path: instructionsPath };
    else digests[path] = digest;
  }

  const current = read(root, SKILLS_LOCK_PATH);
  const present = new Set(files.map(({ skill }) => skill));
  const content: Omit<SkillsLock, "source"> = {
    // One file from this catalog is enough: an older CLI would take it for an
    // outdated one and put its own text back.
    catalogVersion:
      lock === null || upToDate || adopted
        ? catalog.version
        : lock.catalogVersion,
    files: digests,
    instructions,
    lockVersion: SKILLS_LOCK_VERSION,
    skills: selection.skills.filter(name => present.has(name)),
    targets: [...selection.targets],
  };
  // Only the release that rendered the files differs: nothing worth a diff.
  const same =
    lock !== null &&
    serializeLock({ ...content, source: lock.source }) === serializeLock(lock);
  if (!same) {
    changes.push({
      after: serializeLock({ ...content, source }),
      before: current,
      kind: current === null ? "create" : "update",
      path: SKILLS_LOCK_PATH,
      reasons: ["what VitNode manages"],
    });
  }

  return { blocked, changes };
};

/** Folders of a target, for messages. */
export const foldersOf = (targets: readonly SkillTarget[]): string =>
  targets.map(target => `${SKILL_FOLDERS[target]}/`).join(" and ");
