import type { CommandContext, OutputOptions } from "../context";
import type { LoadConfiguredPluginIds } from "../plugins/discover";

import { checkRequirements } from "../../../src/framework/plugin-manifest/compatibility";
import {
  API_PACKAGE,
  CORE_PLUGIN_ID,
} from "../../../src/framework/plugin-routes/core";
import { isStrictVersion } from "../../../src/lib/updates/manifest";
import { EXIT_CODE, UserError } from "../errors";
import { discoverPlugins } from "../plugins/discover";
import { installedVersion, pluginRequirements } from "../plugins/requirements";
import { readPackageJson } from "../project/packages";

interface CompatibilityOptions extends OutputOptions {
  json?: boolean;
  strict?: boolean;
  target?: string;
}

export const runPluginCompatibilityCommand = async (
  { cwd, ui }: CommandContext,
  { json, strict, target }: CompatibilityOptions,
  { loadIds }: { loadIds?: LoadConfiguredPluginIds } = {},
): Promise<number> => {
  if (target !== undefined && !isStrictVersion(target)) {
    throw new UserError("--target needs an exact version such as 2.1.0.");
  }

  const { appRoot, plugins } = await discoverPlugins(cwd, { loadIds });
  const selected = plugins.filter(p => !appRoot || p.configured);
  const versions = new Map<string, null | string>();
  for (const id of [CORE_PLUGIN_ID, API_PACKAGE]) {
    versions.set(id, target ?? installedVersion(appRoot ?? cwd, id));
  }
  for (const plugin of selected) {
    if (plugin.root !== null) versions.set(plugin.id, plugin.version);
  }

  const results = selected.map(({ id, root, version }) => {
    const pkg = root === null ? null : readPackageJson(root);
    const checks = checkRequirements(
      pkg && root ? pluginRequirements(root, pkg) : [],
      versions,
    );
    const conflict = checks.some(
      check => check.status === "incompatible" || check.status === "missing",
    );
    const unknown =
      !version ||
      !isStrictVersion(version) ||
      checks.some(check => check.status === "unknown");

    return {
      checks,
      id,
      status: !pkg
        ? "missing"
        : conflict
          ? "incompatible"
          : unknown
            ? "unknown"
            : "compatible",
      version,
    };
  });

  const conflict = results.some(
    row => row.status === "incompatible" || row.status === "missing",
  );
  const uncertain = results.some(row => row.status === "unknown");
  const empty = selected.length === 0;
  const ok = !conflict && !(strict && (uncertain || empty));

  if (json) {
    ui.line(
      JSON.stringify({
        command: "plugin compatibility",
        data: { plugins: results, target: target ?? null },
        ok,
        schemaVersion: 1,
      }),
    );
  } else {
    ui.header(
      target ? `Plugin compatibility with ${target}` : "Plugin compatibility",
    );
    if (empty) ui.note("No plugins found. Check the app directory.");
    for (const result of results) {
      ui.line(`${result.id} ${result.version ?? "?"} — ${result.status}`);
      if (result.status === "missing") {
        ui.note("Install this plugin or remove its registration.");
        continue;
      }
      for (const check of result.checks) {
        ui.note(
          `${check.id} ${check.installed ?? "?"} · requires ${check.range ?? "?"} · ${check.status}`,
        );
      }
    }
    if (conflict) {
      ui.warning(
        "Install the required dependencies or select a compatible release.",
      );
    }
    if (uncertain) {
      ui.note("Check the installed versions and published dependency ranges.");
    }
    ui.line();
  }

  return ok ? EXIT_CODE.ok : EXIT_CODE.failure;
};
