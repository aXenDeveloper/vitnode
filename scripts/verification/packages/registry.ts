import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { createServer, type ServerResponse } from "node:http";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { VerificationError } from "../errors.ts";
import { type Candidate, isVitNodePackage } from "./candidate.ts";
import {
  integrityOf,
  readTarballManifest,
  shasumOf,
  withExtracted,
} from "./tarball.ts";

const UPSTREAM = "https://registry.npmjs.org";
const ABBREVIATED = "application/vnd.npm.install-v1+json";
const UPSTREAM_ATTEMPTS = 4;
const UPSTREAM_TIMEOUT_MS = 60_000;
const PACKAGE_NAME = /^(?:@[a-z0-9~-][\w.~-]*\/)?[a-z0-9~_-][\w.~-]*$/i;

export interface RegistryStats {
  /** Third-party tarballs served from the download cache. */
  cached: number;
  /** Candidate tarballs served. */
  candidate: number;
  /** VitNode packages asked for that this run does not serve. */
  refused: string[];
  /** Third-party tarballs downloaded from npm. */
  upstream: number;
}

/** One version of the VitNode packages, and the folder with its tarballs. */
export interface Release {
  candidate: Candidate;
  directory: string;
}

export interface CandidateRegistry {
  close: () => Promise<void>;
  /**
   * Answers with another release from now on, and with nothing of the one
   * before. The address stays, so a lockfile written earlier stays usable.
   * Without an argument, the release the registry was started with.
   */
  serve: (release?: Release) => Promise<void>;
  stats: () => RegistryStats;
  url: string;
}

interface Packument {
  versions?: Record<
    string,
    { dist?: { integrity?: string; tarball?: string } }
  >;
}

interface UpstreamTarball {
  integrity: string | undefined;
  url: string;
}

const send = (
  response: ServerResponse,
  status: number,
  body: Buffer | string,
  type = "application/json",
): void => {
  response.writeHead(status, {
    "content-length": Buffer.byteLength(body),
    "content-type": type,
  });
  response.end(body);
};

/** The same package with other bytes, as npm's build of a version would be. */
const alteredTarball = async (
  tarball: string,
  temporary: string,
): Promise<Buffer> =>
  withExtracted(tarball, temporary, async (directory, parent) => {
    await writeFile(join(directory, "substituted.txt"), "Not the candidate.\n");
    const altered = join(parent, "altered.tgz");
    execFileSync("tar", ["-czf", altered, "-C", parent, "package"]);

    return readFile(altered);
  });

/**
 * An npm registry on 127.0.0.1 for one run.
 *
 * VitNode packages come from the candidate and nowhere else: any other
 * `@vitnode/*` name is a 404, never a request to npm, because npm usually has
 * a different build under the same version. Everything else is proxied to npm.
 *
 * Third-party tarballs are kept in `cacheDirectory` under their own hash, so a
 * run can start with an empty package manager cache and still be fast. They
 * are hashed again on every read.
 *
 * Downloads use Node's `fetch`, which follows `HTTPS_PROXY` only with
 * `NODE_USE_ENV_PROXY=1`.
 *
 * Two controls prove that a run notices a wrong package: `withhold` leaves
 * a candidate package out, `substitute` serves altered bytes under the same
 * name and version.
 */
export const startRegistry = async ({
  cacheDirectory,
  candidate,
  directory,
  log,
  substitute,
  withhold,
  temporary,
}: {
  cacheDirectory: string;
  candidate: Candidate;
  directory: string;
  log: (line: string) => void;
  substitute?: string;
  withhold?: string;
  /** Where a substituted package is repacked. */
  temporary: string;
}): Promise<CandidateRegistry> => {
  for (const name of [substitute, withhold]) {
    if (
      name !== undefined &&
      !candidate.packages.some(entry => entry.name === name)
    ) {
      throw new VerificationError("usage", `${name} is not in the candidate.`);
    }
  }
  await mkdir(cacheDirectory, { recursive: true });

  /** The packages of one release. The faults only ever hit the candidate. */
  const readRelease = async (release: Release) => {
    const packages = new Map<
      string,
      { bytes: Buffer; filename: string; packument: (origin: string) => string }
    >();
    const faulty = release.candidate === candidate;
    for (const { filename, name, version } of release.candidate.packages) {
      if (faulty && name === withhold) continue;
      const path = join(release.directory, filename);
      const bytes =
        faulty && name === substitute
          ? await alteredTarball(path, temporary)
          : await readFile(path);
      const manifest = readTarballManifest(path);
      const bin =
        typeof manifest.bin === "string"
          ? { [name.replace(/^@[^/]+\//, "")]: manifest.bin }
          : manifest.bin;
      packages.set(name, {
        bytes,
        filename,
        packument: origin =>
          JSON.stringify({
            _id: name,
            "dist-tags": { canary: version, latest: version },
            name,
            time: { [version]: release.candidate.createdAt },
            versions: {
              [version]: {
                ...manifest,
                bin,
                dist: {
                  integrity: integrityOf(bytes),
                  shasum: shasumOf(bytes),
                  tarball: `${origin}/${name}/-/${filename}`,
                },
              },
            },
          }),
      });
    }

    return packages;
  };
  const own: Release = { candidate, directory };
  let served = await readRelease(own);

  const stats: RegistryStats = {
    cached: 0,
    candidate: 0,
    refused: [],
    upstream: 0,
  };
  const closing = new AbortController();
  /** Upstream tarballs by the path this registry advertises them under. */
  const tarballs = new Map<string, UpstreamTarball>();

  const download = async (url: string, accept = "*/*"): Promise<Response> => {
    for (let attempt = 1; ; attempt++) {
      let failure: string;
      try {
        const response = await fetch(url, {
          headers: { accept },
          signal: AbortSignal.any([
            closing.signal,
            AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
          ]),
        });
        if (response.status < 500 && response.status !== 429) return response;
        failure = `HTTP ${response.status}`;
        await response.body?.cancel();
      } catch (error) {
        failure = (error as Error).message;
      }
      if (closing.signal.aborted || attempt === UPSTREAM_ATTEMPTS) {
        throw new Error(`${url} failed ${attempt} times: ${failure}`);
      }
      log(`retry ${attempt} ${url}: ${failure}`);
      await sleep(250 * 2 ** attempt);
    }
  };

  /** npm's metadata for `name`, with its tarballs pointed at this registry. */
  const readPackument = async (
    name: string,
    accept: string,
  ): Promise<{ body: string; status: number }> => {
    const response = await download(
      `${UPSTREAM}/${name.replace("/", "%2f")}`,
      accept,
    );
    const body = await response.text();
    if (!response.ok) return { body, status: response.status };

    const packument = JSON.parse(body) as Packument;
    for (const { dist } of Object.values(packument.versions ?? {})) {
      if (dist?.tarball === undefined) continue;
      const { origin, pathname } = new URL(dist.tarball);
      if (origin !== UPSTREAM) continue;
      tarballs.set(decodeURIComponent(pathname), {
        integrity: dist.integrity,
        url: dist.tarball,
      });
      dist.tarball = `${url}${pathname}`;
    }

    return { body: JSON.stringify(packument), status: 200 };
  };

  const readTarball = async (
    name: string,
    pathname: string,
  ): Promise<Buffer | null> => {
    // An install from a lockfile never asks for the metadata first.
    if (!tarballs.has(pathname)) await readPackument(name, ABBREVIATED);
    const entry = tarballs.get(pathname);
    if (entry === undefined) return null;

    // Only sha512 is worth trusting a cache on; the rest is passed through.
    const integrity = entry.integrity
      ?.split(/\s+/)
      .find(value => value.startsWith("sha512-"));
    const cachePath =
      integrity === undefined
        ? null
        : join(
            cacheDirectory,
            `${createHash("sha256").update(integrity).digest("hex")}.tgz`,
          );
    if (cachePath !== null) {
      const cached = await readFile(cachePath).catch(() => null);
      if (cached !== null && integrityOf(cached) === integrity) {
        stats.cached++;

        return cached;
      }
    }

    const response = await download(entry.url);
    if (!response.ok) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (cachePath !== null) {
      if (integrityOf(bytes) !== integrity) {
        throw new Error(`${entry.url} does not match its integrity.`);
      }
      // Two runs may share the cache: readers only ever see a whole file.
      const partial = `${cachePath}.${randomUUID()}`;
      await writeFile(partial, bytes);
      await rename(partial, cachePath);
    }
    stats.upstream++;

    return bytes;
  };

  const answer = async (
    method: string,
    path: string,
    accept: string,
    response: ServerResponse,
  ): Promise<void> => {
    if (method !== "GET" && method !== "HEAD") {
      send(response, 405, '{"error":"This registry is read-only."}');

      return;
    }

    const pathname = decodeURIComponent(path);
    const [name, file] = pathname.slice(1).split("/-/", 2);
    if (!PACKAGE_NAME.test(name)) {
      send(response, 404, '{"error":"Not a package."}');

      return;
    }

    if (isVitNodePackage(name)) {
      const entry = served.get(name);
      if (
        entry === undefined ||
        (file !== undefined && file !== entry.filename)
      ) {
        if (!stats.refused.includes(name)) stats.refused.push(name);
        log(`refused ${pathname}`);
        send(
          response,
          404,
          JSON.stringify({ error: `${name} is not in this candidate.` }),
        );
      } else if (file === undefined) {
        send(response, 200, entry.packument(url));
      } else {
        stats.candidate++;
        log(`candidate ${file}`);
        send(response, 200, entry.bytes, "application/octet-stream");
      }

      return;
    }

    if (file === undefined) {
      const { body, status } = await readPackument(name, accept);
      send(response, status, body);

      return;
    }
    const bytes = await readTarball(name, pathname);
    if (bytes === null) send(response, 404, '{"error":"No such tarball."}');
    else send(response, 200, bytes, "application/octet-stream");
  };

  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://registry");
    answer(
      request.method ?? "GET",
      pathname,
      request.headers.accept ?? "application/json",
      response,
    ).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      log(`error ${pathname}: ${message}`);
      if (response.headersSent) response.destroy();
      else send(response, 502, JSON.stringify({ error: message }));
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The registry has no port.");
  }
  const url = `http://127.0.0.1:${address.port}`;

  return {
    close: async () => {
      closing.abort();
      await new Promise<void>(resolve => {
        server.close(() => {
          resolve();
        });
        server.closeAllConnections();
      });
    },
    serve: async (release = own) => {
      served = await readRelease(release);
      stats.refused = [];
    },
    stats: () => ({ ...stats, refused: [...stats.refused] }),
    url,
  };
};
