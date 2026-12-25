import { join } from "node:path";

import type { ProjectInspection } from "../project/context";

import { readPackageJson } from "../project/packages";

/**
 * The project's own plugins, each after the ones it depends on: a plugin
 * compiles against the build output of another.
 */
export const localPluginsInOrder = ({
  context,
  root,
}: ProjectInspection): { id: string; path: string }[] => {
  const plugins = context.plugins.flatMap(({ id, path }) =>
    path === null ? [] : [{ id, path }],
  );
  const ordered: { id: string; path: string }[] = [];
  const visit = (plugin: { id: string; path: string }, trail: string[]) => {
    if (ordered.includes(plugin) || trail.includes(plugin.id)) return;
    const manifest = readPackageJson(join(root, plugin.path));
    const needed = Object.keys({
      ...manifest?.dependencies,
      ...manifest?.devDependencies,
      ...manifest?.peerDependencies,
    });
    for (const other of plugins) {
      if (needed.includes(other.id)) visit(other, [...trail, plugin.id]);
    }
    ordered.push(plugin);
  };
  for (const plugin of plugins) visit(plugin, []);

  return ordered;
};
