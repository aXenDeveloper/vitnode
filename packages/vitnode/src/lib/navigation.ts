import type { SiteNavigationItemRef } from "@vitnode/api/lib/site-navigation";
import type React from "react";

import { isValidNavigationHref } from "@vitnode/api/lib/navigation-href";
import {
  SITE_NAVIGATION_ID_PATTERN,
  SITE_NAVIGATION_PLUGIN_ID_PATTERN,
} from "@vitnode/api/lib/site-navigation-ids";

import type {
  DevErrorHint,
  DevErrorWithHints,
} from "../framework/dev-error/hints";

import {
  MAX_NAMESPACES,
  namespaceProblem,
  normalizeNamespaceList,
} from "../routing/namespaces";

export const NAVIGATION_BOTTOM_BAR_MAX_ITEMS = 4;

// One link rule for the configured menus and the ones saved in the AdminCP.
export {
  isExternalNavigationHref,
  isValidNavigationHref,
  NAVIGATION_HREF_MAX_LENGTH,
} from "@vitnode/api/lib/navigation-href";

export type NavigationIcon = React.ComponentType<{
  className?: string;
  weight?: "duotone";
}>;

/** One link in the site's header or mobile bottom bar. */
export interface NavigationLinkConfig {
  /**
   * A message key (`site.menu.discover_description`) shown under the title in
   * a header dropdown. Must be `namespace.name`.
   */
  description?: string;
  /** A path on this site (`/docs`) or an `https://` URL, at most 2048 characters. */
  href: string;
  icon?: NavigationIcon;
  /** Opens the link in a new tab, with `rel="noopener noreferrer"`. */
  isOpenInNewTab?: boolean;
  /** A message key (`site.menu.docs`), never text. Must be `namespace.name`. */
  title: string;
}

/**
 * A navigation item a plugin offers (see `defineNavItem`), placed in the
 * configured menus by reference - the same `pluginId` and `itemId` a menu
 * saved in the AdminCP stores. The plugin supplies its label, icon and link
 * or panel. An action item (like core's `notifications` or `search`) shows
 * only in the bottom bar; one the site does not know renders nothing.
 *
 * @example
 * ```ts
 * { item: { pluginId: "@vitnode/core", itemId: "notifications" } }
 * ```
 */
export interface NavigationItemConfig {
  item: SiteNavigationItemRef;
}

/** Whether a configured entry is a plugin's item rather than a link. */
export const isNavigationItemConfig = (
  entry: NavigationItemConfig | NavigationLinkConfig,
): entry is NavigationItemConfig => "item" in entry;

/** A dropdown link may start a translated group or fill the menu’s featured card. */
export interface NavigationDropdownLinkConfig extends NavigationLinkConfig {
  /** The heading is a message key. The optional card image uses the same URL rules as a link. */
  presentation?:
    | { type: "group"; heading: string }
    | { type: "featured"; image?: string };
}

/** A header link, optionally with a dropdown. */
export interface NavigationHeaderItemConfig extends NavigationLinkConfig {
  /** Dropdown links. The parent opens the dropdown on hover and follows its own `href` on click, except a click on its chevron. */
  items?: (NavigationItemConfig | NavigationDropdownLinkConfig)[];
}

/**
 * The site's own menus, the frontend config's `navigation`. Checked by
 * `buildConfig`, which throws a {@link NavigationConfigError} on an invalid
 * href or message key, more than 3 bottom-bar links, or keys spread over more
 * namespaces than one request can load.
 */
export interface NavigationConfig {
  /** Links in the site header, in order, or plugins' link items. */
  header?: (NavigationHeaderItemConfig | NavigationItemConfig)[];
  /** Up to 3 shortcuts in the bottom bar on small screens: links, or plugins' items (actions included). */
  mobileBottomBar?: (NavigationItemConfig | NavigationLinkConfig)[];
}

/**
 * Thrown by `buildConfig` for an invalid `navigation`. Carries `hints` that
 * the development error overlay shows next to the message.
 */
export class NavigationConfigError extends Error implements DevErrorWithHints {
  constructor(message: string, hints: readonly DevErrorHint[]) {
    super(`[VitNode navigation] ${message}`);
    this.name = "NavigationConfigError";
    this.hints = hints;
  }

  readonly hints: readonly DevErrorHint[];
}

const HREF_HINTS: DevErrorHint[] = [
  {
    description:
      'Start an href with "/" for a page on this site or "https://" for another site.',
    snippet: "{ href: '/docs', title: 'site.menu.docs' }",
    title: "Use a local or https link",
  },
];

const MESSAGE_KEY_HINTS: DevErrorHint[] = [
  {
    description:
      'Titles, descriptions and group headings are i18n keys such as "site.menu.docs", never text or objects.',
    snippet: "{ href: '/docs',\n  title: 'site.menu.docs' }",
    title: "Use a message key",
  },
  {
    description:
      "TypeScript flags a navigation item with the wrong shape before the app starts.",
    snippet: "pnpm tsc --noEmit",
    title: "Run the type check",
  },
];

const ITEM_HINTS: DevErrorHint[] = [
  {
    description:
      "Point at an item a plugin declares with defineNavItem: its plugin id and its own id.",
    snippet: "{ item: { pluginId: '@vitnode/core', itemId: 'search' } }",
    title: "Use the item's plugin and id",
  },
];

const BOTTOM_BAR_HINTS: DevErrorHint[] = [
  {
    description: `The bottom bar fits ${String(NAVIGATION_BOTTOM_BAR_MAX_ITEMS)} links. Move the rest to navigation.header, where they open from the menu.`,
    snippet:
      "navigation: {\n  header: [/* the extra links */],\n  mobileBottomBar: [/* up to 4 */],\n}",
    title: "Move extra links to the header",
  },
];

const NAMESPACE_HINTS: DevErrorHint[] = [
  {
    description:
      "Put every menu key under one namespace, then add the keys to that namespace's locale file.",
    snippet: "title: 'site.menu.docs'\ntitle: 'site.menu.plugins'",
    title: "Share one namespace",
  },
];

export const navigationMessageNamespace = (key: unknown): null | string => {
  if (typeof key !== "string") return null;

  const separatorAt = key.lastIndexOf(".");
  if (separatorAt <= 0 || separatorAt === key.length - 1) return null;

  const namespace = key.slice(0, separatorAt);

  return namespaceProblem(namespace) === null ? namespace : null;
};

const messageKeysOf = (link: NavigationDropdownLinkConfig): string[] => [
  link.title,
  ...(link.presentation?.type === "group" ? [link.presentation.heading] : []),
  ...(link.description === undefined ? [] : [link.description]),
];

const navigationLinksOf = (
  navigation: NavigationConfig | undefined,
): NavigationLinkConfig[] =>
  [
    ...(navigation?.header ?? []).flatMap(item =>
      isNavigationItemConfig(item) ? [] : [item, ...(item.items ?? [])],
    ),
    ...(navigation?.mobileBottomBar ?? []),
  ].filter(
    (entry): entry is NavigationLinkConfig => !isNavigationItemConfig(entry),
  );

export const navigationMessageNamespaces = (
  navigation: NavigationConfig | undefined,
): string[] =>
  normalizeNamespaceList(
    navigationLinksOf(navigation)
      .flatMap(messageKeysOf)
      .flatMap(key => navigationMessageNamespace(key) ?? []),
  );

const assertNavigationLink = (
  link: NavigationItemConfig | NavigationLinkConfig,
  where: string,
): void => {
  if (isNavigationItemConfig(link)) {
    const { itemId, pluginId } = link.item;
    if (
      !SITE_NAVIGATION_PLUGIN_ID_PATTERN.test(pluginId) ||
      !SITE_NAVIGATION_ID_PATTERN.test(itemId)
    ) {
      throw new NavigationConfigError(
        `The ${where} item ${JSON.stringify(link.item)} needs a plugin id such as "@vitnode/core" and an item id such as "search".`,
        ITEM_HINTS,
      );
    }

    return;
  }
  if (!isValidNavigationHref(link.href)) {
    throw new NavigationConfigError(
      `The ${where} item ${JSON.stringify(link.href)} needs an href that starts with "/" or "https://".`,
      HREF_HINTS,
    );
  }

  for (const key of messageKeysOf(link)) {
    if (navigationMessageNamespace(key) === null) {
      throw new NavigationConfigError(
        `The ${where} item "${link.href}" has the message key ${JSON.stringify(key)}. Use a namespace and a name joined by ".", such as "site.menu.docs".`,
        MESSAGE_KEY_HINTS,
      );
    }
  }
};

export const assertNavigationConfig = (
  navigation: NavigationConfig | undefined,
): void => {
  for (const item of navigation?.header ?? []) {
    assertNavigationLink(item, "header");
    if (isNavigationItemConfig(item)) continue;

    let featured = false;
    for (const child of item.items ?? []) {
      assertNavigationLink(child, "header dropdown");
      if (
        isNavigationItemConfig(child) ||
        child.presentation?.type !== "featured"
      )
        continue;
      if (featured) {
        throw new NavigationConfigError(
          `The dropdown "${item.href}" has more than one featured card.`,
          [
            {
              title: "Choose one card",
              description:
                "Keep the featured presentation on only one dropdown link.",
            },
          ],
        );
      }
      featured = true;
      const { image } = child.presentation;
      if (image !== undefined && !isValidNavigationHref(image)) {
        throw new NavigationConfigError(
          `The featured image for "${child.href}" needs a local path or HTTPS URL.`,
          HREF_HINTS,
        );
      }
    }
  }

  const bottomBar = navigation?.mobileBottomBar ?? [];
  if (bottomBar.length > NAVIGATION_BOTTOM_BAR_MAX_ITEMS) {
    throw new NavigationConfigError(
      `The mobile bottom bar holds up to ${String(NAVIGATION_BOTTOM_BAR_MAX_ITEMS)} links, and ${String(bottomBar.length)} are configured.`,
      BOTTOM_BAR_HINTS,
    );
  }

  for (const item of bottomBar) assertNavigationLink(item, "bottom bar");

  const namespaces = navigationMessageNamespaces(navigation);
  if (namespaces.length > MAX_NAMESPACES) {
    throw new NavigationConfigError(
      `The menus read ${String(namespaces.length)} message namespaces, and at most ${String(MAX_NAMESPACES)} load at once. Keep the menu's keys under one namespace, such as "site.menu".`,
      NAMESPACE_HINTS,
    );
  }
};
