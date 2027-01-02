import type { BlockRegistry } from "@/blocks/types";
import type { VitNodeApiConfig } from "@/vitnode.config";

import { createBlockRegistry } from "@/blocks/registry";
import { registeredFeaturesPlugins } from "@/features/registry";
import { newBuildPluginApiCore } from "@/plugin";

import {
  assertPluginContentModules,
  generatedContentModules,
  packageContentModules,
} from "./content-modules";

/**
 * Core, the config's plugins and the app's own features, checked against their content modules, with
 * the widget registry they add up to. Shared by `VitNodeAPI` and
 * `withServerContext`; installs nothing.
 *
 * @throws A `ContentUrlError` when a plugin's `./content` module does not cover
 * the content URLs it publishes, and an error when two widgets collide.
 */
export const prepareApiPlugins = (
  config: Pick<VitNodeApiConfig, "contentModules" | "plugins">,
): { blockRegistry: BlockRegistry; plugins: VitNodeApiConfig["plugins"] } => {
  const plugins = [
    newBuildPluginApiCore,
    ...config.plugins,
    ...registeredFeaturesPlugins(),
  ];

  assertPluginContentModules({
    loader: config.contentModules
      ? generatedContentModules(config.contentModules)
      : packageContentModules(),
    plugins,
  });

  return {
    blockRegistry: createBlockRegistry(
      plugins.flatMap(plugin => plugin.blocks ?? []),
    ),
    plugins,
  };
};
