import type { NitroModule } from "nitro/types";

/**
 * Server rendering needs synchronous access to every Duotone glyph. Combine
 * the generated data modules in one Worker chunk so loading them does not
 * require a separate Worker module for each shared UI icon. The client keeps
 * the catalog split into lazy groups.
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
            /[\\/](?:@vitnode[\\/]core|packages[\\/]vitnode)[\\/]dist[\\/]src[\\/]icons[\\/](?!_terms\.)/.test(
              id,
            ),
        });
      }
    });
  },
};
