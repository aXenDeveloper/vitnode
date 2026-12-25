import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { hostname } from "node:os";
import { dirname, join } from "node:path";

import type { UpgradePlan } from "./plan";

import { ConfigError } from "../errors";
import { assertInsideProject } from "../skills/lock-file";
import { digestOfPath } from "./fingerprints";
import { shortPlanId } from "./plan";

/** Kept out of Git by its own `.gitignore`. */
export const UPGRADE_FOLDER = ".vitnode/upgrade";
const LOCK = `${UPGRADE_FOLDER}/running.json`;

export type ApplyPhase =
  | "done"
  | "install"
  | "manifests"
  | "plugins"
  | "skills"
  | "versions";

interface Lock {
  host: string;
  pid: number;
  planId: string;
}

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);

    return true;
  } catch (error) {
    // Another user's process answers with EPERM: it runs.
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
};

const readLock = (root: string): null | Partial<Lock> => {
  try {
    return JSON.parse(readFileSync(join(root, LOCK), "utf8")) as Partial<Lock>;
  } catch {
    return null;
  }
};

/** The lockfile an install writes when the project has none yet. */
const DEFAULT_LOCKFILE: Record<string, string> = {
  bun: "bun.lock",
  npm: "package-lock.json",
  pnpm: "pnpm-lock.yaml",
};

/** The files `apply` changes itself: code, manifests and the lockfile. */
export const ownedFiles = ({
  guides,
  lockfile,
  operations,
  project,
}: UpgradePlan): string[] => {
  const lock =
    lockfile.path ?? DEFAULT_LOCKFILE[project.packageManager ?? ""] ?? null;

  return [
    ...new Set([
      ...guides.edits.map(({ path }) => path),
      ...operations.map(({ path }) => path),
      ...(lock === null ? [] : [lock]),
    ]),
  ];
};

/**
 * What one `apply` changed and how far it got, with a copy of every file it
 * owns. It lives in the project, so it outlives a crashed process.
 */
export class UpgradeRecord {
  constructor(root: string, plan: UpgradePlan) {
    this.root = root;
    this.plan = plan;
    this.folder = `${UPGRADE_FOLDER}/${shortPlanId(plan.planId)}`;
  }
  /** Digests of the files as `apply` left them. */
  private readonly left = new Map<string, null | string>();
  private readonly plan: UpgradePlan;
  private readonly root: string;
  readonly folder: string;

  /** Remembers the current content of `paths` as this run's own work. */
  own(paths: readonly string[] = ownedFiles(this.plan)): void {
    for (const path of paths) {
      this.left.set(path, digestOfPath(this.root, path));
    }
  }

  phase(phase: ApplyPhase, status: "failed" | "finished" | "running"): void {
    writeFileSync(
      join(this.root, this.folder, "record.json"),
      `${JSON.stringify(
        {
          planId: this.plan.planId,
          phase,
          status,
          files: ownedFiles(this.plan).map(path => ({
            path,
            // `false`: the file didn't exist, so restoring means deleting it.
            existed: existsSync(join(this.root, this.folder, "before", path)),
          })),
        },
        null,
        2,
      )}\n`,
    );
  }

  /**
   * Puts the owned files back, unless somebody changed one since this run
   * last touched it. Returns what was restored and what was left.
   */
  restore(): { kept: string[]; restored: string[] } {
    const kept: string[] = [];
    const restored: string[] = [];
    for (const path of ownedFiles(this.plan)) {
      const file = join(this.root, path);
      const backup = join(this.root, this.folder, "before", path);
      const now = digestOfPath(this.root, path);
      const before = existsSync(backup) ? readFileSync(backup) : null;
      if (
        before !== null &&
        now === digestOfPath(this.root, `${this.folder}/before/${path}`)
      ) {
        continue;
      }
      if (now !== this.left.get(path)) {
        kept.push(path);
        continue;
      }
      if (before === null) rmSync(file, { force: true });
      else writeFileSync(file, before);
      restored.push(path);
    }

    return { kept, restored };
  }

  start(): void {
    const folder = join(this.root, this.folder);
    rmSync(folder, { force: true, recursive: true });
    mkdirSync(folder, { recursive: true });
    for (const path of ownedFiles(this.plan)) {
      const file = join(this.root, path);
      if (!existsSync(file)) continue;
      const backup = join(folder, "before", path);
      mkdirSync(dirname(backup), { recursive: true });
      writeFileSync(backup, readFileSync(file));
    }
    this.own();
    this.phase("manifests", "running");
  }
}

/** Whether an earlier run stopped halfway, or one is running now. */
export const assertNoOtherRun = (root: string): void => {
  if (!existsSync(join(root, LOCK))) return;
  const lock = readLock(root);
  const running =
    lock?.pid === undefined || lock.host !== hostname() || isAlive(lock.pid);
  if (running) {
    throw new ConfigError("Another upgrade is running in this project.", {
      code: "upgrade.running",
      hint: `Wait until it ends. If nothing is running, delete ${LOCK} and try again.`,
    });
  }
  const folder = `${UPGRADE_FOLDER}/${shortPlanId(lock.planId ?? "")}`;
  throw new ConfigError("The last upgrade stopped before it could finish.", {
    code: "upgrade.interrupted",
    details: [
      `${folder}/record.json says how far it got.`,
      `${folder}/before holds the package.json files and the lockfile from before.`,
    ],
    hint: `Put those files back or finish the upgrade by hand, install, then delete ${LOCK}.`,
  });
};

/** Lets one `apply` in at a time. Returns the function that lets go. */
export const takeLock = (root: string, planId: string): (() => void) => {
  assertInsideProject(root, LOCK);
  mkdirSync(join(root, UPGRADE_FOLDER), { recursive: true });
  writeFileSync(join(root, UPGRADE_FOLDER, ".gitignore"), "*\n");
  const lock: Lock = { host: hostname(), pid: process.pid, planId };
  try {
    writeFileSync(join(root, LOCK), `${JSON.stringify(lock)}\n`, {
      flag: "wx",
    });
  } catch (error) {
    assertNoOtherRun(root);
    throw error;
  }

  return () => {
    rmSync(join(root, LOCK), { force: true });
  };
};
