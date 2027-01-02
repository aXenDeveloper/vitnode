import type { ResolvedFeature } from "./define";

import { resolveFeature } from "./define";
import { buildFeaturesPlugin } from "./plugin";

/** What the app's generated config registered, `null` for an app without features. */
let registered: null | {
  features: readonly ResolvedFeature[];
  plugin: ReturnType<typeof buildFeaturesPlugin>;
  timeZone: string;
} = null;

/**
 * Serves the features in an app's `src/features`. Called by the generated
 * `src/generated/api-config.gen.ts` before the API config is built; a second
 * call replaces the first, as when the dev server reloads the file.
 *
 * @throws When a declaration can't work, naming the file, the property and the
 * fix.
 */
export const registerFeatures = (
  features: Readonly<Record<string, unknown>>,
  { timeZone }: { timeZone: string },
): void => {
  const resolved = Object.entries(features).map(([name, feature]) =>
    resolveFeature(name, feature),
  );
  registered =
    resolved.length === 0
      ? null
      : {
          features: resolved,
          plugin: buildFeaturesPlugin(resolved, { timeZone }),
          timeZone,
        };
};

/** The plugin that serves the app's features, to add to the configured ones. */
export const registeredFeaturesPlugins = () =>
  registered === null ? [] : [registered.plugin];

/** The app's features as declared, with the time zone their days are in. */
export const registeredFeatures = (): {
  features: readonly ResolvedFeature[];
  timeZone: string;
} => registered ?? { features: [], timeZone: "UTC" };
