import type { NitroModule } from "nitro/types";

/**
 * Server rendering prepares all Duotone path data for synchronous lookup.
 * Combine it in one Worker chunk, keeping picker terms and client loads lazy.
 */
export const workerIconsNitroModule: NitroModule = {
  name: "vitnode:worker-icons",
  setup: nitro => {
    nitro.hooks.hook("build:config", (_nitro, { rolldown }) => {
      const splitting = rolldown?.output?.codeSplitting;
      if (typeof splitting === "object") {
        splitting.groups?.unshift({
          name: "phosphor-icons",
          includeDependenciesRecursively: false,
          test: (id: string) =>
            /[\\/](?:@vitnode[\\/]core|packages[\\/]vitnode)[\\/]dist[\\/]src[\\/]icon-data[\\/](?!_terms\.)/.test(
              id,
            ),
        });
      }
    });
  },
};
