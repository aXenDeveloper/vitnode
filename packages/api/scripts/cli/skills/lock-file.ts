import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { join, sep } from "node:path";
import { z } from "zod";

import type { SkillsLock } from "./catalog";

import { ConfigError } from "../errors";
import {
  SKILL_TARGETS,
  SKILLS_LOCK_PATH,
  SKILLS_LOCK_VERSION,
} from "./catalog";

/** The only files a lock may name: Markdown inside one skill's own folder. */
const MANAGED_PATH =
  /^\.(?:agents|claude)\/skills\/[a-z0-9-]+\/(?:[a-z0-9-]+\/)*[A-Za-z0-9_-]+\.md$/;

const digest = z.string().regex(/^sha256-[0-9a-f]{64}$/);

const lockSchema = z.strictObject({
  catalogVersion: z.int().positive(),
  files: z.record(z.string().regex(MANAGED_PATH), digest),
  instructions: z
    .strictObject({ digest, path: z.enum(["AGENTS.md", "CLAUDE.md"]) })
    .nullable(),
  lockVersion: z.literal(SKILLS_LOCK_VERSION),
  skills: z.array(z.string().regex(/^[a-z0-9-]+$/)),
  source: z.string().max(64),
  targets: z.array(z.enum(SKILL_TARGETS)).min(1),
});

const RESTORE = `Restore ${SKILLS_LOCK_PATH} from version control. VitNode doesn't change skill files it can't account for.`;

/** `null` when the project has no managed skills. */
export const readSkillsLock = (root: string): null | SkillsLock => {
  const file = join(root, SKILLS_LOCK_PATH);
  if (!existsSync(file)) return null;
  assertInsideProject(root, SKILLS_LOCK_PATH);

  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    raw = null;
  }
  const version = (raw as null | { lockVersion?: unknown })?.lockVersion;
  if (typeof version === "number" && version > SKILLS_LOCK_VERSION) {
    throw new ConfigError(
      `${SKILLS_LOCK_PATH} was written by a newer VitNode CLI.`,
      {
        code: "skills.lock_newer",
        hint: "Run the skills commands with the VitNode version that wrote it, or a later one.",
      },
    );
  }
  const parsed = lockSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConfigError(`${SKILLS_LOCK_PATH} is damaged.`, {
      code: "skills.lock_invalid",
      details: parsed.error.issues
        .slice(0, 5)
        .map(({ message, path }) => `${path.join(".") || "file"}: ${message}`),
      hint: RESTORE,
    });
  }

  return parsed.data;
};

/**
 * Refuses a path that leaves the project through a symbolic link, or that is
 * one itself: writing it would change a file somewhere else.
 */
export const assertInsideProject = (root: string, path: string): void => {
  const refuse = (link: string) => {
    throw new ConfigError(`${link} is a symbolic link VitNode won't follow.`, {
      code: "skills.unsafe_path",
      hint: "Replace the link with a real folder or file, then run the command again.",
    });
  };
  const inside = realpathSync(root) + sep;
  const segments = path.split("/");

  for (let depth = 1; depth <= segments.length; depth += 1) {
    const partial = segments.slice(0, depth).join("/");
    const stat = lstatSync(join(root, partial), { throwIfNoEntry: false });
    if (stat === undefined) return;
    if (!stat.isSymbolicLink()) continue;
    if (depth === segments.length) refuse(partial);
    try {
      if (realpathSync(join(root, partial)).startsWith(inside)) continue;
    } catch {
      // A link to nothing.
    }
    refuse(partial);
  }
};
