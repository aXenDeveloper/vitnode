import type { SiteNavigationItemRef } from "@vitnode/api/lib/site-navigation";

import { CompassIcon, HouseIcon } from "@phosphor-icons/react/ssr";
import { FEATURES_PLUGIN_ID } from "@vitnode/api/features/plugin-id";
import { siteNavigationItemKey } from "@vitnode/api/lib/site-navigation-display";
import { manifest } from "@vitnode/api/manifest";

import type {
  NavActionItemDefinition,
  NavItemDefinition,
  PluginNavigation,
} from "@/lib/nav-items";
import type { BuildPluginReturn } from "@/lib/plugin";

import { appFeatureLinks } from "@/lib/app-features";
import { defineNavItem, isNavActionItem } from "@/lib/nav-items";

import { notificationsNavItem } from "../notifications/nav-item";
import { searchNavItem } from "../search/nav-item";

const CORE_NAVIGATION = {
  headerActions: [notificationsNavItem],
  items: [
    defineNavItem({
      description: "core.global.nav_items.home_desc",
      href: "/",
      icon: HouseIcon,
      id: "home",
      title: "core.global.nav_items.home",
    }),
    defineNavItem({
      description: "core.global.nav_items.discover_desc",
      href: "/discover",
      icon: CompassIcon,
      id: "discover",
      title: "core.global.nav_items.discover",
    }),
    searchNavItem,
    notificationsNavItem,
  ],
} satisfies PluginNavigation;

/** An item with the plugin that offers it. */
export interface RegisteredNavItem {
  item: NavItemDefinition;
  /** `pluginId:itemId`, unique across the site. */
  key: string;
  pluginId: string;
  /** The plugin's display name; `null` for core and the app's own features. */
  pluginTitle: null | string;
}

/** A header action with the plugin that offers it. */
export interface RegisteredHeaderAction extends RegisteredNavItem {
  item: NavActionItemDefinition;
}

interface Registry {
  /** The app's features it was built with, which the dev server replaces. */
  features: ReturnType<typeof appFeatureLinks>;
  byKey: Map<string, RegisteredNavItem>;
  headerActions: RegisteredHeaderAction[];
  items: RegisteredNavItem[];
}

const registries = new WeakMap<readonly BuildPluginReturn[], Registry>();

const registryOf = (plugins: readonly BuildPluginReturn[]): Registry => {
  const features = appFeatureLinks();
  const cached = registries.get(plugins);
  if (cached?.features === features) return cached;

  const sources: {
    navigation: PluginNavigation | undefined;
    pluginId: string;
    pluginTitle: null | string;
  }[] = [
    {
      navigation: CORE_NAVIGATION,
      pluginId: manifest.id,
      pluginTitle: null,
    },
    ...plugins.map(plugin => ({
      navigation: plugin.navigation,
      pluginId: plugin.pluginId,
      pluginTitle: plugin.manifest?.title ?? plugin.pluginId,
    })),
    {
      navigation: { items: features.map(({ item }) => item) },
      pluginId: FEATURES_PLUGIN_ID,
      pluginTitle: null,
    },
  ];
  const registry: Registry = {
    byKey: new Map(),
    features,
    headerActions: [],
    items: [],
  };
  for (const { navigation, pluginId, pluginTitle } of sources) {
    for (const item of navigation?.items ?? []) {
      const key = siteNavigationItemKey({ itemId: item.id, pluginId });
      const entry = { item, key, pluginId, pluginTitle };
      registry.items.push(entry);
      registry.byKey.set(key, entry);
    }
    for (const item of navigation?.headerActions ?? []) {
      if (!isNavActionItem(item)) continue;
      const key = siteNavigationItemKey({ itemId: item.id, pluginId });
      registry.headerActions.push({ item, key, pluginId, pluginTitle });
    }
  }
  registries.set(plugins, registry);

  return registry;
};

/**
 * Every navigation item administrators can pick: core's first, then each
 * plugin's in the order of `buildConfig({ plugins })`, then the app's own
 * features.
 */
export const registeredNavItems = (
  plugins: readonly BuildPluginReturn[],
): readonly RegisteredNavItem[] => registryOf(plugins).items;

/** The item a saved row points at, or `undefined` once it is gone. */
export const findRegisteredNavItem = (
  plugins: readonly BuildPluginReturn[],
  ref: SiteNavigationItemRef,
): RegisteredNavItem | undefined =>
  registryOf(plugins).byKey.get(siteNavigationItemKey(ref));

/** The action items shown in the header on every public page, core's first. */
export const registeredHeaderActions = (
  plugins: readonly BuildPluginReturn[],
): readonly RegisteredHeaderAction[] => registryOf(plugins).headerActions;

/** The message keys of every item's title and description. */
export const navItemMessageKeys = (
  plugins: readonly BuildPluginReturn[],
): string[] =>
  registryOf(plugins).items.flatMap(({ item }) =>
    item.description === undefined
      ? [item.title]
      : [item.title, item.description],
  );
