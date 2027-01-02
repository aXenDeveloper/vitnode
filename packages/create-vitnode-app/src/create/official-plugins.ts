import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { CreateCliReturn } from "../questions.js";

import { registerPluginInSource } from "../plugin/create/add-plugin-to-config.js";

/** A first-party plugin a new app can start with. */
interface OfficialPlugin {
  /** Exported by `<packageName>/config.api`. */
  apiFactory: string;
  /** Exported by `<packageName>/config`. */
  factory: string;
  hint: string;
  /** Its part of the home page. */
  home: {
    /** The main button. `icon` is a Phosphor icon export. */
    action: { href: string; icon: string; text: string };
    /** Exported by `<packageName>/blocks`. */
    blocks: readonly string[];
    /** The blocks as the page renders them. */
    jsx: string;
  };
  label: string;
  /** The `id` of the plugin's `defineNavItem`, linked from the site header. */
  navItemId: string;
  packageName: string;
}

/**
 * The plugins `create-vitnode-app` offers. Each is published to npm with the
 * same version as `@vitnode/core`, so a new app pins them to that range.
 */
export const OFFICIAL_PLUGINS = {
  blog: {
    apiFactory: "blogApiPlugin",
    factory: "blogPlugin",
    hint: "Articles, categories, comments and reactions, with an AdminCP editor.",
    home: {
      action: { href: "/blog", icon: "NewspaperIcon", text: "Read the blog" },
      blocks: ["LatestArticles"],
      jsx: "      <LatestArticles limit={3} />",
    },
    label: "Blog",
    navItemId: "articles",
    packageName: "@vitnode/blog",
  },
  forum: {
    apiFactory: "forumApiPlugin",
    factory: "forumPlugin",
    hint: "Forums, topics, nested comments, reactions and moderators.",
    home: {
      action: { href: "/forum", icon: "ChatsIcon", text: "Open the forum" },
      blocks: ["ForumList", "LatestTopics"],
      jsx: `      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-8">
        <LatestTopics limit={6} />
        <ForumList />
      </div>`,
    },
    label: "Forum",
    navItemId: "forums",
    packageName: "@vitnode/forum",
  },
} as const satisfies Record<string, OfficialPlugin>;

export type OfficialPluginId = keyof typeof OFFICIAL_PLUGINS;

export const OFFICIAL_PLUGIN_IDS = Object.keys(
  OFFICIAL_PLUGINS,
) as OfficialPluginId[];

interface ConfigFile {
  builder: "buildApiConfig" | "buildConfig";
  path: string;
}

/**
 * The config files a generated project registers plugins in: the frontend
 * `vitnode.config.ts` wherever there is a web app, and every
 * `vitnode.api.config.ts`.
 */
const pluginConfigFiles = ({
  mode,
  monorepo,
  root,
}: {
  mode: CreateCliReturn["mode"];
  monorepo?: boolean;
  root: string;
}): ConfigFile[] => {
  const web = join(root, "apps", "web", "src");
  const api = join(root, "apps", "api", "src");

  if (mode === "apiMonorepo") {
    return [
      { builder: "buildConfig", path: join(web, "vitnode.config.ts") },
      { builder: "buildApiConfig", path: join(api, "vitnode.api.config.ts") },
    ];
  }

  if (mode === "onlyApi") {
    const src = monorepo ? api : join(root, "src");

    return [
      { builder: "buildApiConfig", path: join(src, "vitnode.api.config.ts") },
    ];
  }

  const src = monorepo ? web : join(root, "src");

  return [
    { builder: "buildConfig", path: join(src, "vitnode.config.ts") },
    { builder: "buildApiConfig", path: join(src, "vitnode.api.config.ts") },
  ];
};

/**
 * Adds each plugin's import and factory call to the `plugins` array of a
 * config source.
 *
 * @throws when the source has no `plugins` array to add to - the templates
 * always do, so that is a broken template.
 */
const registerPluginsInSource = (
  source: string,
  {
    builder,
    plugins,
  }: { builder: ConfigFile["builder"]; plugins: readonly OfficialPluginId[] },
): string => {
  const isApi = builder === "buildApiConfig";

  return plugins.reduce((current, id) => {
    const plugin = OFFICIAL_PLUGINS[id];
    const result = registerPluginInSource(current, {
      builder,
      factory: isApi ? plugin.apiFactory : plugin.factory,
      module: `${plugin.packageName}/${isApi ? "config.api" : "config"}`,
    });

    if (
      result.status !== "registered" &&
      result.status !== "already-registered"
    ) {
      throw new Error(
        `Could not register ${plugin.packageName}: no plugins array in the ${builder}() call.`,
      );
    }

    return result.source;
  }, source);
};

const HEADER_ARRAY = /\n([ \t]*)header: \[\n/;

/**
 * Puts each plugin's own navigation item (its label, icon and link) at the
 * start of the frontend config's `navigation.header`.
 *
 * @throws when the source has no multi-line `header: [` array - the template
 * always does, so that is a broken template.
 */
const addHeaderNavItemsToSource = (
  source: string,
  plugins: readonly OfficialPluginId[],
): string => {
  const match = HEADER_ARRAY.exec(source);
  if (!match) {
    throw new Error(
      "Could not add the plugins' header links: no navigation.header array in vitnode.config.ts.",
    );
  }

  const indent = `${match[1]}  `;
  const items = plugins
    .map(id => {
      const { navItemId, packageName } = OFFICIAL_PLUGINS[id];

      return `${indent}{ item: { itemId: "${navItemId}", pluginId: "${packageName}" } },\n`;
    })
    .join("");
  const end = match.index + match[0].length;

  return `${source.slice(0, end)}${items}${source.slice(end)}`;
};

/** Registers the chosen plugins in every config file of a generated project. */
export const addOfficialPlugins = async ({
  plugins,
  ...project
}: {
  mode: CreateCliReturn["mode"];
  monorepo?: boolean;
  plugins: readonly OfficialPluginId[];
  root: string;
}) => {
  for (const { builder, path } of pluginConfigFiles(project)) {
    const source = await readFile(path, "utf-8");
    const registered = registerPluginsInSource(source, { builder, plugins });
    await writeFile(
      path,
      builder === "buildConfig"
        ? addHeaderNavItemsToSource(registered, plugins)
        : registered,
    );
  }
};
