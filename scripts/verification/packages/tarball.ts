import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { join, relative, sep } from "node:path";

import type { Manifest } from "../../publish/pack.ts";

export interface TarballManifest extends Manifest {
  bin?: Record<string, string> | string;
  exports?: unknown;
}

export const integrityOf = (bytes: Buffer): string =>
  `sha512-${createHash("sha512").update(bytes).digest("base64")}`;

export const shasumOf = (bytes: Buffer): string =>
  createHash("sha1").update(bytes).digest("hex");

export const readTarballManifest = (tarball: string): TarballManifest =>
  JSON.parse(
    execFileSync("tar", ["-xOzf", tarball, "package/package.json"], {
      encoding: "utf8",
    }),
  ) as TarballManifest;

/** Paths inside the tarball's `package/` folder. */
export const listTarball = (tarball: string): string[] =>
  execFileSync("tar", ["-tzf", tarball], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  })
    .split(/\r?\n/)
    .filter(path => path.startsWith("package/") && !path.endsWith("/"))
    .map(path => path.slice("package/".length));

/** Extracts a tarball into a folder in `temporary` for the length of `use`. */
export const withExtracted = async <T>(
  tarball: string,
  temporary: string,
  use: (packageDirectory: string, parent: string) => Promise<T>,
): Promise<T> => {
  const parent = await mkdtemp(join(temporary, "tarball-"));
  try {
    execFileSync("tar", ["-xzf", tarball, "-C", parent]);

    return await use(join(parent, "package"), parent);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
};

/**
 * SHA-256 of every file below `directory`, keyed by its `/`-separated path.
 * Only a top-level `node_modules` is left out: that is where a package manager
 * puts the package's own dependencies.
 */
export const hashFiles = async (
  directory: string,
): Promise<Map<string, string>> => {
  const hashes = new Map<string, string>();
  const visit = async (current: string): Promise<void> => {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      const name = relative(directory, path).split(sep).join("/");
      if (name === "node_modules") continue;
      if (entry.isDirectory()) await visit(path);
      else {
        hashes.set(
          name,
          entry.isFile()
            ? createHash("sha256")
                .update(await readFile(path))
                .digest("hex")
            : "not a regular file",
        );
      }
    }
  };
  await visit(directory);

  return hashes;
};
