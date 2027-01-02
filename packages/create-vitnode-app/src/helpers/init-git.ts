import { rm } from "node:fs/promises";
import { join } from "node:path";

import { spawnCommand } from "./spawn-command.js";

export type InitGitResult =
  | "already-in-repository"
  | "created"
  | "failed"
  | "git-unavailable"
  | "uncommitted";

export const DEFAULT_GIT_BRANCH = "main";

const runGit = async (args: string[], cwd: string): Promise<boolean> =>
  new Promise<boolean>(resolve => {
    const child = spawnCommand("git", args, { cwd, stdio: "ignore" });

    child.on("error", () => {
      resolve(false);
    });
    child.on("close", code => {
      resolve(code === 0);
    });
  });

export const initGitRepository = async ({
  root,
  branch = DEFAULT_GIT_BRANCH,
  commitMessage = "Initial commit from Create VitNode App",
  exclude = [],
}: {
  branch?: string;
  commitMessage?: string;
  /** Names in `root` to leave out of the commit, such as an `.npmrc` with a token. */
  exclude?: readonly string[];
  root: string;
}): Promise<InitGitResult> => {
  if (!(await runGit(["--version"], root))) {
    return "git-unavailable";
  }

  if (await runGit(["rev-parse", "--is-inside-work-tree"], root)) {
    return "already-in-repository";
  }

  const removeGitDirectory = async () => {
    await rm(join(root, ".git"), { force: true, recursive: true });
  };

  const initialized =
    (await runGit(["init", "--initial-branch", branch], root)) ||
    ((await runGit(["init"], root)) &&
      (await runGit(["symbolic-ref", "HEAD", `refs/heads/${branch}`], root)));

  if (!initialized) {
    await removeGitDirectory();

    return "failed";
  }

  // `git add` fails on a pathspec that names an ignored file, and an ignored
  // file stays out of the commit anyway.
  const ignored = await Promise.all(
    exclude.map(
      async name => await runGit(["check-ignore", "-q", "--", name], root),
    ),
  );
  const staged = await runGit(
    [
      "add",
      "-A",
      "--",
      ".",
      ...exclude
        .filter((_, index) => !ignored[index])
        .map(name => `:(exclude,top)${name}`),
    ],
    root,
  );
  if (!staged) {
    await removeGitDirectory();

    return "failed";
  }

  // Without an identity, as in a fresh container, git refuses to commit. The
  // repository is still worth having.
  return (await runGit(["commit", "-m", commitMessage], root))
    ? "created"
    : "uncommitted";
};
