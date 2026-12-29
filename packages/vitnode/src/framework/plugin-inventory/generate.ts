import type {
  FrontendPluginInventoryEntry,
  PluginAuthor,
  PluginManifest,
  PluginUpdateSource,
} from "@vitnode/api/lib/plugin-manifest";

import { assertPluginManifest } from "@vitnode/api/lib/plugin-manifest";

import { PLUGIN_ROUTES_ERROR_PREFIX as ERROR_PREFIX } from "../plugin-routes/diagnostics.js";

export const PLUGIN_MANIFEST_SUBPATH = "manifest.gen";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isNullableString = (value: unknown): value is null | string =>
  value === null || typeof value === "string";

const isAuthor = (value: unknown): value is PluginAuthor =>
  isRecord(value) &&
  typeof value.name === "string" &&
  isNullableString(value.email) &&
  isNullableString(value.url);

const isUpdateSource = (value: unknown): value is PluginUpdateSource =>
  isRecord(value) && typeof value.url === "string";

const manifestFrom = (
  value: unknown,
  pluginId: string,
  where: string,
): null | PluginManifest => {
  if (value === undefined) return null;

  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.title !== "string" ||
    !isNullableString(value.icon) ||
    !isNullableString(value.description) ||
    !isNullableString(value.version) ||
    !(value.license === undefined || isNullableString(value.license)) ||
    !(
      value.updates === undefined ||
      value.updates === null ||
      isUpdateSource(value.updates)
    ) ||
    !(
      value.author === undefined ||
      value.author === null ||
      isAuthor(value.author)
    )
  ) {
    throw new Error(
      `${ERROR_PREFIX} ${where} is not a plugin manifest. Pass \`manifest\` from the plugin's generated \`src/manifest.gen.ts\`.`,
    );
  }

  const manifest: PluginManifest = {
    author:
      value.author === undefined || value.author === null
        ? null
        : {
            email: value.author.email,
            name: value.author.name,
            url: value.author.url,
          },
    description: value.description,
    icon: value.icon,
    id: value.id,
    license: value.license ?? null,
    title: value.title,
    updates:
      value.updates === undefined || value.updates === null
        ? null
        : { url: value.updates.url },
    version: value.version,
  };
  assertPluginManifest(pluginId, manifest, where);

  return manifest;
};

export const pluginInventoryFromLoadedConfig = (
  plugins: readonly unknown[],
  source: string,
): FrontendPluginInventoryEntry[] =>
  plugins.flatMap((plugin, index) => {
    if (!isRecord(plugin) || typeof plugin.pluginId !== "string") return [];

    return [
      {
        id: plugin.pluginId,
        manifest: manifestFrom(
          plugin.manifest,
          plugin.pluginId,
          `\`vitNodeConfig.plugins[${String(index)}].manifest\` in ${source}`,
        ),
      },
    ];
  });

const literal = (value: null | string): string =>
  value === null ? "null" : JSON.stringify(value);

const entrySource = ({ id, manifest }: FrontendPluginInventoryEntry): string =>
  manifest === null
    ? `  { id: ${literal(id)}, manifest: null },\n`
    : `  {
    id: ${literal(id)},
    manifest: {
      id: ${literal(manifest.id)},
      title: ${literal(manifest.title)},
      icon: ${literal(manifest.icon)},
      description: ${literal(manifest.description)},
      author: ${
        manifest.author === null
          ? "null"
          : `{
        name: ${literal(manifest.author.name)},
        email: ${literal(manifest.author.email)},
        url: ${literal(manifest.author.url)},
      }`
      },
      license: ${literal(manifest.license)},
      version: ${literal(manifest.version)},
      updates: ${
        manifest.updates === undefined || manifest.updates === null
          ? "null"
          : `{ url: ${literal(manifest.updates.url)} }`
      },
    },
  },
`;

/**
 * `frontendPlugins`: the plugins configured in `src/vitnode.config.ts` and the
 * manifest each one registers, sorted by id. Plain data - no plugin code.
 */
export const frontendPluginsDeclaration = (
  entries: readonly FrontendPluginInventoryEntry[],
): string => {
  const sorted = [...entries].sort((a, b) =>
    a.id === b.id ? 0 : a.id < b.id ? -1 : 1,
  );

  return `export const frontendPlugins: FrontendPluginInventory = [
${sorted.map(entrySource).join("")}]
`;
};
