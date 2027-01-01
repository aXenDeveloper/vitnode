import type { CommandContext } from "../context";
import type { UpgradeAdapters } from "./sources";

import { findOnPath } from "./tools";

export interface GitState {
  /** The branch, `null` outside Git or on a detached commit. */
  branch: null | string;
  /** Of the files asked about: changed, staged or not in Git yet. */
  pending: string[];
  repository: boolean;
}

const SHARED_BRANCHES = new Set(["canary", "main", "master", "production"]);

export const isSharedBranch = (branch: null | string): boolean =>
  branch !== null && SHARED_BRANCHES.has(branch);

/** Reads the state of a few files. Changes nothing, not even Git's index. */
export const readGitState = async (
  { env, platform }: Pick<CommandContext, "env" | "platform">,
  run: UpgradeAdapters["run"],
  root: string,
  paths: readonly string[],
): Promise<GitState> => {
  const command = findOnPath("git", env, platform);
  const git = async (...args: string[]) =>
    command === null
      ? { code: 1, output: "" }
      : run({
          args: ["--no-optional-locks", ...args],
          capture: true,
          command,
          cwd: root,
        });
  const inside = await git("rev-parse", "--is-inside-work-tree");
  if (inside.code !== 0 || !inside.output.includes("true")) {
    return { branch: null, pending: [], repository: false };
  }
  const branch = await git("symbolic-ref", "--short", "-q", "HEAD");
  const pending: string[] = [];
  for (const path of paths) {
    const status = await git("status", "--porcelain", "--", path);
    if (status.code !== 0 || status.output.trim() !== "") pending.push(path);
  }

  return {
    branch: branch.code === 0 ? branch.output.trim() : null,
    pending,
    repository: true,
  };
};
