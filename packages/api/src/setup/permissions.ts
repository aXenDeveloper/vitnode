import type {
  PermissionsStaffArgs,
  PermissionStaffModules,
} from "@/lib/permission-staff";

/** A moderator permission of the site, under the names `can:` takes. */
export interface ModeratorPermission {
  dependsOn: string[];
  /** What it allows, from the plugin's locale file. */
  label: string;
  module: string;
  permission: string;
  pluginId: string;
  scope?: string;
  /** The permission without `can_`, e.g. `close`. */
  verb: string;
}

const verbOf = (permission: string): string => permission.replace(/^can_/, "");

const shortId = (pluginId: string): string =>
  pluginId.split("/").pop() ?? pluginId;

/**
 * Every moderator permission the plugins declare. `labels` is keyed like the
 * locale files: `{pluginId}:{module}:{permission}`.
 */
export const listModeratorPermissions = (
  plugins: readonly { moderator: PermissionStaffModules; pluginId: string }[],
  labels: Readonly<Record<string, string>> = {},
): ModeratorPermission[] =>
  plugins.flatMap(({ moderator, pluginId }) =>
    Object.entries(moderator).flatMap(([module, entries]) =>
      entries.map(({ dependsOn, permission, scope }) => {
        const verb = verbOf(permission);

        return {
          dependsOn,
          label:
            labels[`${pluginId}:${module}:${permission}`] ??
            verb.replaceAll("_", " "),
          module,
          permission,
          pluginId,
          ...(scope === undefined ? {} : { scope }),
          verb,
        };
      }),
    ),
  );

/**
 * Arranging a page's widgets is no part of editing posts, so these permissions
 * answer to the module's name only.
 */
const WIDGETS_MODULE = "widgets";

/** The shortest name of a permission, shared by every place that has it. */
export const moderatorPermissionName = ({
  module,
  verb,
}: Pick<ModeratorPermission, "module" | "verb">): string =>
  module === WIDGETS_MODULE ? module : verb;

/** The short name, `module`, `module.verb`, and each under the plugin's short id. */
const namesOf = (entry: ModeratorPermission): readonly string[] => {
  const { pluginId, verb } = entry;
  // `can: [bike-repairs]` is read with an underscore, like every other name.
  const module = entry.module.replaceAll("-", "_");
  const plugin = shortId(pluginId).replaceAll("-", "_");

  return [
    moderatorPermissionName(entry),
    module,
    plugin,
    `${module}.${verb}`,
    `${plugin}.${module}`,
    `${plugin}.${moderatorPermissionName(entry)}`,
    `${plugin}.${module}.${verb}`,
  ];
};

const normalizeName = (name: string): string =>
  name
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/(^|\.)can_/g, "$1")
    // A closed topic shows a lock, so both words are in use for it.
    .replace(/(^|\.)lock$/, "$1close");

const keyOf = ({
  module,
  permission,
  plugin,
}: Pick<PermissionsStaffArgs, "module" | "permission" | "plugin">): string =>
  `${plugin}:${module}:${permission}`;

/**
 * The grants behind the names in `can:`. A permission brings the ones it
 * depends on, since the API drops a grant without them, and a scoped one covers
 * the whole scope. Names that match nothing come back in `unknown`.
 */
export const resolveModeratorPermissions = (
  names: readonly string[],
  catalog: readonly ModeratorPermission[],
): { grants: PermissionsStaffArgs[]; unknown: string[] } => {
  const grants = new Map<string, PermissionsStaffArgs>();
  const unknown: string[] = [];

  const grant = (entry: ModeratorPermission) => {
    const args = {
      module: entry.module,
      permission: entry.permission,
      plugin: entry.pluginId,
      ...(entry.scope === undefined
        ? {}
        : { scope: { family: entry.scope, mode: "all" as const } }),
    };
    if (grants.has(keyOf(args))) return;
    grants.set(keyOf(args), args);
    for (const needed of entry.dependsOn) {
      const dependency = catalog.find(
        other =>
          other.pluginId === entry.pluginId &&
          other.module === entry.module &&
          other.permission === needed,
      );
      if (dependency) grant(dependency);
    }
  };

  for (const name of names) {
    const wanted = normalizeName(name);
    const matches = catalog.filter(entry => namesOf(entry).includes(wanted));
    if (matches.length === 0) unknown.push(name);
    matches.forEach(grant);
  }

  return { grants: [...grants.values()], unknown };
};

/** The grants `current` lacks. A grant narrowed to some resources counts as there. */
export const missingGrants = (
  current: readonly PermissionsStaffArgs[],
  wanted: readonly PermissionsStaffArgs[],
): PermissionsStaffArgs[] => {
  const held = new Set(current.map(keyOf));

  return wanted.filter(grant => !held.has(keyOf(grant)));
};

/** One line per short name, with what it allows in each place it applies. */
export const describeModeratorPermissions = (
  catalog: readonly ModeratorPermission[],
): string[] => {
  const byName = Map.groupBy(catalog, moderatorPermissionName);
  const width = Math.max(0, ...[...byName.keys()].map(name => name.length));

  return [...byName]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, entries]) => {
      const places = Map.groupBy(entries, entry => entry.label);

      return `${name.padEnd(width)}  ${[...places]
        .map(
          ([label, same]) =>
            `${label} (${same
              .map(({ module, pluginId }) => `${shortId(pluginId)}.${module}`)
              .join(", ")})`,
        )
        .join("; ")}`;
    });
};
