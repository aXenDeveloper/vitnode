import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Visitor } from "oxc-parser";
import valid from "semver/functions/valid.js";

import type { UpdateChannel } from "../../../src/lib/updates/manifest";
import type { ResultIssue } from "../json/result";
import type { ContextPackage, ProjectInspection } from "../project/context";
import type { PackageJson } from "../project/packages";

import {
  API_PACKAGE,
  CORE_PLUGIN_ID,
} from "../../../src/framework/plugin-routes/core";
import { UPDATE_CHANNELS } from "../../../src/lib/updates/manifest";
import { updateSourceUrlProblem } from "../../../src/lib/updates/source-url";
import { manifest as coreManifest } from "../../../src/manifest";
import {
  findCalls,
  getProperty,
  objectArgument,
  objectValue,
  parseSource,
  stringValue,
  unwrap,
} from "../generate/ast";
import { isOfficialPackage } from "../project/context";
import { findPackageDir, readPackageJson } from "../project/packages";

/** Where VitNode publishes the updates of core and its own plugins. */
export const OFFICIAL_FEED = coreManifest.updates.url;

/**
 * - `core`: `@vitnode/api` and `@vitnode/core`, always one version.
 * - `official`: another `@vitnode` package.
 * - `thirdParty`: a registered plugin of another publisher.
 */
export type PackageKind = "core" | "official" | "thirdParty";

export interface InventoryPackage extends ContextPackage {
  /**
   * Versions other packages brought along, such as a plugin's own copy of
   * core: the package that did, and what it got.
   */
  copies: { through: string; version: string }[];
  /** Its key in an update feed. Core's packages share one. */
  feedId: string;
  feedUrl: null | string;
  kind: PackageKind;
}

export interface Inventory {
  issues: ResultIssue[];
  packages: InventoryPackage[];
  /** `updates` of the API config. `null`: it can't be read without running it. */
  updates: { channel: null | UpdateChannel; enabled: boolean | null };
}

const isCorePackage = (id: string) =>
  id === API_PACKAGE || id === CORE_PLUGIN_ID;

/**
 * The update feed an installed plugin declares, read from its build output as
 * text. Importing it would run the plugin.
 */
const declaredFeed = (dir: string): null | string => {
  let found: null | string = null;
  for (const file of ["manifest.gen.js", "plugin-info.js", "manifest.js"]) {
    const path = join(dir, "dist", "src", file);
    if (found !== null || !existsSync(path)) continue;
    try {
      const { program } = parseSource(path, readFileSync(path, "utf8"));
      new Visitor({
        ObjectExpression(object) {
          const updates = objectValue(getProperty(object, "updates"));
          if (updates !== null) {
            found ??= stringValue(getProperty(updates, "url"));
          }
        },
      }).visit(program);
    } catch {
      // Build output that can't be parsed declares nothing VitNode can use.
    }
  }

  return found !== null && updateSourceUrlProblem(found) === null
    ? found
    : null;
};

const isChannel = (value: null | string): value is UpdateChannel =>
  UPDATE_CHANNELS.some(channel => channel === value);

/** `updates: { enabled, channel }` of the API configs, read from source. */
const readUpdatesSetting = (files: readonly string[]): Inventory["updates"] => {
  const setting: Inventory["updates"] = { channel: null, enabled: true };
  for (const file of files) {
    if (!existsSync(file)) continue;
    try {
      const { program } = parseSource(file, readFileSync(file, "utf8"));
      const [call] = findCalls(program, "buildApiConfig");
      const options = call === undefined ? null : objectArgument(call);
      if (options === null) return { channel: null, enabled: null };
      const property = getProperty(options, "updates");
      const mentioned = options.properties.some(
        entry =>
          entry.type === "SpreadElement" ||
          (entry.key.type === "Identifier" && entry.key.name === "updates"),
      );
      if (!mentioned) continue;
      const updates = objectValue(property);
      if (updates === null) return { channel: null, enabled: null };
      const enabled = getProperty(updates, "enabled");
      if (enabled !== null) {
        const value = unwrap(enabled.value);
        if (value.type !== "Literal" || typeof value.value !== "boolean") {
          return { channel: null, enabled: null };
        }
        setting.enabled = value.value;
      }
      const channel = getProperty(updates, "channel");
      if (channel !== null) {
        const value = stringValue(channel);
        if (!isChannel(value)) return { channel: null, enabled: null };
        setting.channel = value;
      }
    } catch {
      return { channel: null, enabled: null };
    }
  }

  return setting;
};

const DEPENDENCY_FIELDS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
] as const satisfies readonly (keyof PackageJson)[];

/** What the project says about the VitNode packages it uses. Reads only files. */
export const readInventory = ({
  context,
  root,
}: ProjectInspection): Inventory => {
  const issues: ResultIssue[] = [];
  const folders = [
    ...new Set([
      ".",
      ...context.apps.map(({ path }) => path),
      ...context.plugins.flatMap(({ path }) => (path === null ? [] : [path])),
      ...context.packages.flatMap(({ declared }) =>
        declared.map(({ path }) => path),
      ),
    ]),
  ];

  const thirdParty = context.plugins
    .filter(({ official, source }) => !official && source === "package")
    .map(({ id }): ContextPackage => {
      const declared = folders.flatMap(path => {
        const manifest = readPackageJson(join(root, path));

        return DEPENDENCY_FIELDS.flatMap(field => {
          const range = manifest?.[field]?.[id];

          return range === undefined ? [] : [{ field, path, range }];
        });
      });

      return {
        declared,
        id,
        installed: [...new Set(declared.map(({ path }) => path))].map(path => {
          const dir = findPackageDir(join(root, path), id);

          return {
            path,
            version:
              dir === null ? null : (readPackageJson(dir)?.version ?? null),
          };
        }),
      };
    });

  const localIds = new Set(
    context.plugins.flatMap(({ id, source }) =>
      source === "workspace" ? [id] : [],
    ),
  );
  const all = [...context.packages, ...thirdParty].filter(
    // A first-party plugin that is part of this workspace is not installed.
    ({ id }) => !localIds.has(id),
  );
  const dirOf = (entry: ContextPackage) =>
    entry.installed
      .map(({ path }) => findPackageDir(join(root, path), entry.id))
      .find(dir => dir !== null) ?? null;

  const packages = all.map((entry): InventoryPackage => {
    const { id } = entry;
    const kind: PackageKind = isCorePackage(id)
      ? "core"
      : isOfficialPackage(id)
        ? "official"
        : "thirdParty";
    const dir = kind === "thirdParty" ? dirOf(entry) : null;

    return {
      ...entry,
      copies: all.flatMap(other => {
        const from = other.id === id ? null : dirOf(other);
        const copy = from === null ? null : findPackageDir(from, id);
        const version =
          copy === null ? null : (readPackageJson(copy)?.version ?? null);

        return version === null || valid(version) === null
          ? []
          : [{ through: other.id, version }];
      }),
      feedId: kind === "core" ? CORE_PLUGIN_ID : id,
      // Every first-party package is VitNode's own to announce, also the
      // releases that shipped before their package declared the feed.
      feedUrl:
        dir === null
          ? kind === "thirdParty"
            ? null
            : OFFICIAL_FEED
          : declaredFeed(dir),
      kind,
    };
  });

  const updates = readUpdatesSetting(
    context.apps
      .filter(({ hasApi }) => hasApi)
      .map(({ path }) => join(root, path, "src", "vitnode.api.config.ts")),
  );
  if (updates.enabled === null) {
    issues.push({
      code: "upgrade.updates_setting_unknown",
      message:
        "The updates setting of the API config can't be read without running it.",
      nextStep:
        "Write updates.enabled and updates.channel as plain values in buildApiConfig.",
    });
  }

  for (const { id, registered } of context.plugins) {
    const { api, web } = registered;
    const sides = [api, web];
    if (!sides.includes("registered") || !sides.includes("notRegistered")) {
      continue;
    }
    const dir = folders
      .map(path => findPackageDir(join(root, path), id))
      .find(found => found !== null);
    // A plugin may have only one half.
    const half = api === "registered" ? "config.js" : "config.api.js";
    if (dir == null || !existsSync(join(dir, "dist", "src", half))) continue;
    issues.push({
      code: "upgrade.registration_differs",
      message: `${id} is registered in the ${api === "registered" ? "API" : "web"} config only.`,
      nextStep: "Register it in both configs, or in neither.",
      plugin: id,
    });
  }

  return { issues, packages, updates };
};
