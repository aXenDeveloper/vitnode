import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

import { readPackageJson } from "../project/packages";

/** All package watchers in the same workspace share this semaphore. */
const slotsDirectory = (root: string): string => {
  let directory = root;
  while (
    !readPackageJson(directory)?.workspaces &&
    !existsSync(join(directory, "pnpm-workspace.yaml"))
  ) {
    const parent = dirname(directory);
    if (parent === directory) {
      directory = root;
      break;
    }
    directory = parent;
  }

  return join(directory, "node_modules", ".cache", "vitnode", "emit-slots");
};

// Remove only the marker we observed. A competing watcher might already
// have reclaimed a slot after a SIGKILL and acquired it with a new marker.
const release = (slot: string, marker: string) => {
  rmSync(join(slot, marker), { force: true });
  try {
    rmdirSync(slot);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOENT" && code !== "ENOTEMPTY" && code !== "EEXIST")
      throw error;
  }
};

const occupied = (slot: string): boolean => {
  let marker: string | undefined;
  try {
    [marker] = readdirSync(slot);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
  if (!marker) return false;
  const pid = Number(marker.split("-")[0]);
  if (!Number.isSafeInteger(pid) || pid <= 0) return true;
  try {
    process.kill(pid, 0);

    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") return true;
    release(slot, marker);

    return false;
  }
};

/**
 * Claim one of a bounded set of slots across Turbo processes. Renaming a
 * non-empty directory publishes the PID atomically and cannot overwrite a
 * non-empty slot. A dead owner's slot is reclaimed on the next attempt.
 */
export const withDeclarationSlot = async (
  root: string,
  closed: () => boolean,
  compile: () => Promise<void>,
  jobs = Number(process.env.VITNODE_DEV_DECLARATION_JOBS),
) => {
  const count = Number.isSafeInteger(jobs) && jobs > 0 ? jobs : 2;
  const directory = slotsDirectory(root);
  const marker = `${String(process.pid)}-${randomUUID()}`;
  const candidate = join(directory, marker);
  mkdirSync(candidate, { recursive: true });
  writeFileSync(join(candidate, marker), "");
  const tryClaim = () => {
    for (let index = 0; index < count; index += 1) {
      const slot = join(directory, String(index));
      if (occupied(slot)) continue;
      try {
        renameSync(candidate, slot);
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (
          code === "EEXIST" ||
          code === "ENOTEMPTY" ||
          (code === "EPERM" && existsSync(slot))
        )
          continue;
        throw error;
      }
      return slot;
    }

    return null;
  };

  let claimed: null | string = null;
  try {
    while (!closed()) {
      claimed = tryClaim();
      if (claimed) break;
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    if (claimed) await compile();
  } finally {
    release(claimed ?? candidate, marker);
  }
};
