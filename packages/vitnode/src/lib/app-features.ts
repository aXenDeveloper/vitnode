import { FEATURES_PLUGIN_ID } from "@vitnode/api/features/plugin-id";

import type { AppFeatureEntry } from "@/tanstack/features";

import type { NavItemDefinition } from "./nav-items";
import type { NavigationConfig } from "./navigation";

import { isNavigationItemConfig } from "./navigation";

/** A link to one of the app's own features. */
export interface AppFeatureLink {
  /** Whether the header shows it on its own, without a menu that names it. */
  inHeader: boolean;
  /** Whether it leads to one of a feature's other pages, not to its main one. */
  isSubPage?: boolean;
  item: NavItemDefinition;
}

let features: readonly AppFeatureEntry[] = [];
let links: readonly AppFeatureLink[] = [];

/**
 * Offers the app's features as navigation items. Called once by the generated
 * `features.gen.ts` before anything renders; again when the dev server reloads
 * it.
 */
export const setAppFeatureLinks = (next: readonly AppFeatureLink[]): void => {
  links = next;
};

/** Remembers the app's features, for what shows them outside their own pages. */
export const setAppFeatures = (next: readonly AppFeatureEntry[]): void => {
  features = next;
};

/** The app's features, as `features.gen.ts` lists them. */
export const appFeatures = (): readonly AppFeatureEntry[] => features;

/** The features' links; the same array until they change. */
export const appFeatureLinks = (): readonly AppFeatureLink[] => links;

const merged = new WeakMap<
  readonly AppFeatureLink[],
  Map<NavigationConfig | undefined, NavigationConfig | undefined>
>();

/** What a site is about comes before this page about all of it. */
const DISCOVER = "/discover";

/**
 * The configured menus with a header link to each feature they don't already
 * have: last, but before Discover. A menu saved in the AdminCP is left as it is; the links can be
 * picked there.
 */
export const withAppFeatureLinks = (
  config: NavigationConfig | undefined,
): NavigationConfig | undefined => {
  if (links.length === 0) return config;
  const cached =
    merged.get(links) ??
    new Map<NavigationConfig | undefined, NavigationConfig | undefined>();
  merged.set(links, cached);
  if (cached.has(config)) return cached.get(config);

  const header = config?.header ?? [];
  const entries = header.flatMap(entry =>
    isNavigationItemConfig(entry) ? [entry] : [entry, ...(entry.items ?? [])],
  );
  const missing = links.filter(
    ({ inHeader, item }) =>
      inHeader &&
      !entries.some(entry =>
        isNavigationItemConfig(entry)
          ? entry.item.pluginId === FEATURES_PLUGIN_ID &&
            entry.item.itemId === item.id
          : entry.href === item.href,
      ),
  );
  const discover = header.findIndex(
    entry => !isNavigationItemConfig(entry) && entry.href === DISCOVER,
  );
  const end = discover === -1 ? header.length : discover;
  const result = {
    ...config,
    header: [
      ...header.slice(0, end),
      ...missing.map(({ item }) => ({
        item: { itemId: item.id, pluginId: FEATURES_PLUGIN_ID },
      })),
      ...header.slice(end),
    ],
  };
  cached.set(config, result);

  return result;
};
