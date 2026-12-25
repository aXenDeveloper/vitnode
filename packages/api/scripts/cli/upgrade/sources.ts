import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

import type { UpdateManifest } from "../../../src/lib/updates/manifest";
import type { UpgradeGuides } from "../../update-manifest/upgrade-guides";
import type { Env } from "../context";
import type { ProcessResult, RunProcessOptions } from "../project/processes";
import type { Codemod } from "./codemods";

import { readBoundedChunks } from "../../../src/lib/read-bounded-chunks";
import {
  fetchUpdateSource,
  UpdateSourceError,
} from "../../../src/lib/updates/fetch-source";
import { parseUpdateManifest } from "../../../src/lib/updates/manifest";
import { parseUpgradeGuides } from "../../update-manifest/upgrade-guides";
import { runProcess } from "../project/processes";
import { CODEMODS } from "./codemods";

/** What one npm version declares about the packages around it. */
export interface RegistryVersion {
  dependencies: Record<string, string>;
  deprecated: boolean;
  engines: Record<string, string>;
  optionalPeers: string[];
  peerDependencies: Record<string, string>;
}

export type SourceFailure = "failed" | "offline" | "unsupported";

export type FeedResult =
  | { detail: string; status: SourceFailure }
  | { manifest: UpdateManifest; status: "ok" };

/** `missing`: the publisher has no such file, which is not an error. */
export type GuidesResult =
  | { detail: string; status: SourceFailure }
  | { guides: UpgradeGuides; status: "ok" }
  | { status: "missing" };

export type RegistryResult =
  | { detail: string; status: "failed" | "offline" }
  | { status: "missing" }
  | { status: "ok"; versions: Record<string, RegistryVersion> };

/**
 * Everything the upgrade commands take from outside the project, so a test
 * can run them on local fixtures.
 */
export interface UpgradeAdapters {
  /** The code changes this CLI ships. */
  codemods: readonly Codemod[];
  /** One publisher's update manifest. Never throws. */
  feed: (url: string) => Promise<FeedResult>;
  /** The upgrade guides VitNode publishes. Never throws. */
  guides: (url: string) => Promise<GuidesResult>;
  /** The Node.js version the project's tools run on. */
  nodeVersion: string;
  now: () => Date;
  /** The published versions of one package. Never throws. */
  registry: (id: string) => Promise<RegistryResult>;
  run: (options: RunProcessOptions) => Promise<ProcessResult>;
}

const DEFAULT_REGISTRY = "https://registry.npmjs.org/";
const REGISTRY_TIMEOUT_MS = 20_000;
/** Abbreviated metadata of a package with thousands of versions stays below. */
const REGISTRY_MAX_BYTES = 32 * 1024 * 1024;

// Old and unusual versions leave fields out or fill them oddly. That must not
// hide the others.
const strings = z.record(z.string(), z.string()).default({}).catch({});

const packumentSchema = z.object({
  versions: z.record(
    z.string(),
    z.object({
      dependencies: strings,
      deprecated: z.unknown().optional(),
      engines: strings,
      peerDependencies: strings,
      peerDependenciesMeta: z
        .record(z.string(), z.object({ optional: z.boolean().optional() }))
        .default({})
        .catch({}),
    }),
  ),
});

export const parsePackument = (value: unknown): RegistryResult => {
  const parsed = packumentSchema.safeParse(value);
  if (!parsed.success) {
    return { detail: "The answer has no list of versions.", status: "failed" };
  }

  return {
    status: "ok",
    versions: Object.fromEntries(
      Object.entries(parsed.data.versions).map(
        ([version, { peerDependenciesMeta, ...rest }]) => [
          version,
          {
            ...rest,
            deprecated: Boolean(rest.deprecated),
            optionalPeers: Object.keys(peerDependenciesMeta).filter(
              peer => peerDependenciesMeta[peer]?.optional === true,
            ),
          },
        ],
      ),
    ),
  };
};

const httpUrl = (value: string | undefined): null | string => {
  try {
    const url = new URL(value ?? "");
    const http = url.protocol === "https:" || url.protocol === "http:";
    // A registry address with a password in it is not sent anywhere.
    if (!http || url.username !== "" || url.password !== "") return null;

    return url.href.endsWith("/") ? url.href : `${url.href}/`;
  } catch {
    return null;
  }
};

/**
 * The registry `@vitnode` packages install from: the `@vitnode` scope or the
 * default of `.npmrc`, else the one the package manager put in the environment.
 * Only the address is read. Tokens stay with the package manager.
 */
export const registryFor = (id: string, root: string, env: Env): string => {
  const scope = id.startsWith("@") ? id.split("/")[0] : null;
  const files = [root, env.HOME ?? env.USERPROFILE].flatMap(dir => {
    if (dir === undefined) return [];
    const file = join(dir, ".npmrc");

    return existsSync(file) ? [readFileSync(file, "utf8")] : [];
  });
  const setting = (key: string): null | string => {
    for (const text of files) {
      for (const line of text.split(/\r?\n/)) {
        const [name, ...value] = line.split("=");
        if (name?.trim() === key) {
          return httpUrl(value.join("=").trim().replace(/^"|"$/g, ""));
        }
      }
    }

    return null;
  };

  return (
    (scope === null ? null : setting(`${scope}:registry`)) ??
    httpUrl(env.npm_config_registry) ??
    setting("registry") ??
    DEFAULT_REGISTRY
  );
};

const OFFLINE_CODES = new Set([
  "EAI_AGAIN",
  "ECONNREFUSED",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ENOTFOUND",
]);

const readRegistry = async (
  id: string,
  root: string,
  env: Env,
): Promise<RegistryResult> => {
  const base = registryFor(id, root, env);
  try {
    const response = await fetch(new URL(id.replace("/", "%2f"), base), {
      headers: { accept: "application/vnd.npm.install-v1+json" },
      signal: AbortSignal.timeout(REGISTRY_TIMEOUT_MS),
    });
    if (response.status === 404) {
      await response.body?.cancel();

      return { status: "missing" };
    }
    if (!response.ok || response.body === null) {
      await response.body?.cancel();

      return {
        detail: `The registry answered with status ${String(response.status)}.`,
        status: "failed",
      };
    }
    const { chunks, size } = await readBoundedChunks(
      response.body,
      REGISTRY_MAX_BYTES,
      () => {
        throw new Error("The answer is too large.");
      },
    );

    return parsePackument(
      JSON.parse(Buffer.concat(chunks, size).toString("utf8")),
    );
  } catch (error) {
    const code = (error as { cause?: { code?: string } }).cause?.code;
    const timeout = error instanceof Error && error.name === "TimeoutError";

    return timeout || (code !== undefined && OFFLINE_CODES.has(code))
      ? { detail: "The registry can't be reached.", status: "offline" }
      : { detail: "The registry's answer can't be read.", status: "failed" };
  }
};

const readFeed = async (url: string): Promise<FeedResult> => {
  try {
    const result = await fetchUpdateSource(url);
    if (result.kind !== "fetched") {
      return { detail: "The feed sent no content.", status: "failed" };
    }
    const parsed = parseUpdateManifest(result.body);
    if (parsed.ok) return { manifest: parsed.manifest, status: "ok" };

    return {
      detail: parsed.error,
      status: parsed.reason === "unsupported_schema" ? "unsupported" : "failed",
    };
  } catch (error) {
    const reason = error instanceof UpdateSourceError ? error.reason : null;

    return reason === "network" || reason === "timeout"
      ? { detail: "The feed can't be reached.", status: "offline" }
      : {
          detail: `The feed can't be used (${reason ?? "unknown error"}).`,
          status: "failed",
        };
  }
};

const readGuides = async (url: string): Promise<GuidesResult> => {
  try {
    const result = await fetchUpdateSource(url);
    if (result.kind !== "fetched") {
      return { detail: "The server sent no content.", status: "failed" };
    }
    const parsed = parseUpgradeGuides(result.body);

    return parsed.ok
      ? { guides: parsed.guides, status: "ok" }
      : { detail: parsed.error, status: "unsupported" };
  } catch (error) {
    if (!(error instanceof UpdateSourceError)) {
      return { detail: "Unknown error.", status: "failed" };
    }
    const { detail, reason } = error;
    if (reason === "http_error" && detail === "404") {
      return { status: "missing" };
    }
    if (reason === "invalid_json" || reason === "too_large") {
      return { detail: "The file isn't valid.", status: "unsupported" };
    }

    return reason === "network" || reason === "timeout"
      ? { detail: "The server can't be reached.", status: "offline" }
      : { detail: `The file can't be used (${reason}).`, status: "failed" };
  }
};

/** Keeps one request per address, however many packages share it. */
const once = <T>(read: (key: string) => Promise<T>) => {
  const results = new Map<string, Promise<T>>();

  return async (key: string): Promise<T> => {
    const known = results.get(key) ?? read(key);
    results.set(key, known);

    return known;
  };
};

export const createUpgradeAdapters = (
  root: string,
  env: Env,
): UpgradeAdapters => ({
  codemods: CODEMODS,
  feed: once(readFeed),
  guides: once(readGuides),
  nodeVersion: process.versions.node,
  now: () => new Date(),
  registry: once(async id => readRegistry(id, root, env)),
  run: runProcess,
});
