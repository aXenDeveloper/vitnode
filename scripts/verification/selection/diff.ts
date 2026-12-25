import { execFileSync } from "node:child_process";

import type { Change, Diff } from "./select.ts";

import { VerificationError } from "../errors.ts";

/** Runs git without a shell. A revision or path is only ever an argument. */
const git = (root: string, args: string[]): string =>
  execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });

export const commitOf = (root: string, revision: string): string => {
  try {
    return git(root, [
      "rev-parse",
      "--verify",
      "--quiet",
      "--end-of-options",
      `${revision}^{commit}`,
    ]).trim();
  } catch {
    throw new VerificationError(
      "usage",
      `This clone has no commit "${revision}". Fetch it first.`,
    );
  }
};

const isStatus = (letter: string): letter is Change["status"] =>
  ["A", "C", "D", "M", "R", "T"].includes(letter);

/**
 * Parses `git diff --name-status -z`: every field ends with a NUL, so a path
 * may hold spaces, quotes or line breaks. A rename and a copy have two paths.
 */
export const parseChanges = (
  output: string,
): { changes: Change[]; doubts: string[] } => {
  const fields = output.split("\0");
  if (fields.pop() !== "") {
    return { changes: [], doubts: ["the diff ends in the middle of an entry"] };
  }
  const changes: Change[] = [];
  const doubts: string[] = [];
  while (fields.length > 0) {
    const code = fields.shift() ?? "";
    const status = code[0] ?? "";
    const first = fields.shift();
    const second = status === "R" || status === "C" ? fields.shift() : first;
    if (
      first === undefined ||
      second === undefined ||
      !/^[A-Z]\d*$/.test(code)
    ) {
      doubts.push("the diff has an entry that can't be read");
      break;
    }
    if (!isStatus(status)) {
      doubts.push(`git reports the unusual status ${code} for a path`);
      continue;
    }
    changes.push(
      second === first
        ? { path: first, status }
        : { from: first, path: second, status },
    );
  }

  return { changes, doubts };
};

/**
 * What `head` changes since it left `base`, both exact commits. Without one
 * clear merge base the answer is a doubt, never a shorter list.
 */
export const readDiff = (root: string, base: string, head: string): Diff => {
  let mergeBases: string[] = [];
  try {
    mergeBases = git(root, ["merge-base", "--all", base, head])
      .split("\n")
      .filter(Boolean);
  } catch {
    // Exit 1: unrelated histories, or a clone too shallow to know better.
  }
  const range = {
    base,
    head,
    mergeBase: mergeBases.length === 1 ? mergeBases[0] : null,
  };
  if (range.mergeBase === null) {
    return {
      changes: [],
      doubts: [
        mergeBases.length === 0
          ? "base and head have no common commit in this clone"
          : "base and head have more than one merge base",
      ],
      range,
    };
  }

  return {
    ...parseChanges(
      git(root, [
        "diff",
        "--name-status",
        "-z",
        "--find-renames",
        "--find-copies",
        "--no-ext-diff",
        range.mergeBase,
        head,
      ]),
    ),
    range,
  };
};
