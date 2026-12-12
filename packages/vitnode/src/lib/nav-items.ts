import type React from "react";

import { isValidNavigationHref } from "@vitnode/api/lib/navigation-href";
import { SITE_NAVIGATION_ID_PATTERN } from "@vitnode/api/lib/site-navigation-ids";

import type { NavigationIcon } from "./navigation";

/** What an action item's panel is told by the surface that opens it. */
export interface NavItemPanelProps {
  /** Closes the popover or drawer, e.g. after the user follows a link in it. */
  close: () => void;
  /**
   * Where the panel opened: `popover` from the header, `drawer` from the
   * mobile bottom bar.
   */
  surface: "drawer" | "popover";
  /**
   * The surface's accessible title. Render it once, with the panel's visible
   * heading inside; without it, the surface is announced by the item's label.
   */
  Title: React.ComponentType<{ children: React.ReactNode; className?: string }>;
}

/** What an action item shows right now. */
export interface NavItemActionStatus {
  /**
   * A number badge on the icon, such as unread notifications. `0` hides it.
   * The icon rings like a bell each time the count grows.
   */
  count?: number;
  /**
   * The button's accessible name, such as "Notifications, 3 unread".
   * Defaults to the item's label.
   */
  label?: string;
}

/**
 * The behaviour of an action item: a button with an optional count badge that
 * opens a panel instead of following a link.
 */
export interface NavItemAction {
  /**
   * The panel the button opens: a popover in the header, a drawer from the
   * bottom in the mobile bottom bar. Wrap heavy panels in `React.lazy`; core
   * renders it inside `Suspense` only while it is open.
   */
  panel: React.ComponentType<NavItemPanelProps>;
  /**
   * Optional. A React hook, called on every render of the button, returning a
   * function that loads what the panel needs (its code, messages, first data)
   * so it opens without suspending. Surfaces call it when the user shows
   * intent (hover, focus, press), and the mobile bottom bar also once the
   * browser is idle: a tap gives no warning, and a panel that suspends on
   * open cannot focus its input inside the tap, so phones keep the keyboard
   * down. Return a stable function (`React.useCallback`), idempotent and
   * cheap to call again.
   */
  usePrepare?: () => () => void;
  /**
   * A React hook, called on every render of the button: return `null` to hide
   * the item (for example for guests), or the badge count and accessible label.
   */
  useStatus: () => NavItemActionStatus | null;
}

interface NavItemBase<Id extends string> {
  /**
   * A message key (`namespace.name`) shown under the title in a header
   * dropdown, unless the administrator writes their own.
   */
  description?: string;
  /** Shown when the administrator picks no icon of their own. */
  icon?: NavigationIcon;
  /** Unique within the plugin: letters, digits, `_` and `-`, at most 64. */
  id: Id;
  /**
   * A message key (`namespace.name`) for the label, unless the administrator
   * writes their own. Also names the item in the AdminCP picker.
   */
  title: string;
}

/** An item that links to a page: the AdminCP picks it without seeing `href`. */
export interface NavLinkItemDefinition<
  Id extends string = string,
> extends NavItemBase<Id> {
  action?: never;
  /** A path on this site (`/blog`) or an `https://` URL. */
  href: string;
  /** Opens the link in a new tab, with `rel="noopener noreferrer"`. */
  isOpenInNewTab?: boolean;
}

/** An item that opens a panel, like notifications. Only for the mobile bottom bar and the header's actions. */
export interface NavActionItemDefinition<
  Id extends string = string,
> extends NavItemBase<Id> {
  action: NavItemAction;
  href?: never;
  isOpenInNewTab?: never;
}

/** A navigation item a plugin offers: a link or an action. See {@link defineNavItem}. */
export type NavItemDefinition<Id extends string = string> =
  | NavActionItemDefinition<Id>
  | NavLinkItemDefinition<Id>;

/**
 * What a plugin adds to the site's navigation, given to `buildPlugin` as
 * `navigation`.
 */
export interface PluginNavigation {
  /**
   * Action items shown in the header next to search, on every public page,
   * in this order. Each must also be one of `items`.
   */
  headerActions?: NavActionItemDefinition[];
  /**
   * Items an administrator can pick in AdminCP → System → Navigation: links
   * for the header and the bottom bar, actions for the bottom bar.
   */
  items?: NavItemDefinition[];
}

/** Whether an item opens a panel rather than following a link. */
export const isNavActionItem = (
  item: NavItemDefinition,
): item is NavActionItemDefinition => item.action !== undefined;

const isMessageKey = (key: unknown): boolean =>
  typeof key === "string" && /^[^.\s]+(?:\.[^.\s]+)+$/.test(key);

/**
 * Declares a navigation item a plugin offers to the site's menus. List it in
 * `buildPlugin({ navigation: { items } })`; administrators then pick it in
 * AdminCP → System → Navigation by its label, never by its address, and the
 * row follows the plugin when it changes `href`, `icon` or `title`.
 *
 * - A **link item** has an `href` and can go in the header, a dropdown or the
 *   mobile bottom bar.
 * - An **action item** has an `action` instead: a button with a count badge
 *   that opens a panel (a popover in the header, a drawer from the bottom on
 *   phones). It can go in the mobile bottom bar, and in the header's actions
 *   through `navigation.headerActions`.
 *
 * Browser-safe; returns the definition unchanged.
 *
 * @throws When `id` is not 1-64 letters, digits, `_` or `-`, `title` or
 * `description` is not a message key, or `href` is not a `/` path or an
 * `https://` URL.
 *
 * @example
 * ```tsx
 * export const forumNavItem = defineNavItem({
 *   id: "forums",
 *   title: "@vitnode/forum.nav.forums",
 *   icon: MessagesSquareIcon,
 *   href: "/forum",
 * });
 *
 * export const messagesNavItem = defineNavItem({
 *   id: "messages",
 *   title: "@acme/messages.nav.title",
 *   icon: MailIcon,
 *   action: {
 *     useStatus: useMessagesStatus,
 *     panel: React.lazy(() => import("./messages-panel")),
 *   },
 * });
 * ```
 */
export function defineNavItem<const Id extends string>(
  item: NavActionItemDefinition<Id>,
): NavActionItemDefinition<Id>;
export function defineNavItem<const Id extends string>(
  item: NavLinkItemDefinition<Id>,
): NavLinkItemDefinition<Id>;
export function defineNavItem<const Id extends string>(
  item: NavItemDefinition<Id>,
): NavItemDefinition<Id> {
  if (!SITE_NAVIGATION_ID_PATTERN.test(item.id)) {
    throw new Error(
      `[VitNode navigation] The navigation item id ${JSON.stringify(item.id)} must be 1-64 letters, digits, "_" or "-".`,
    );
  }
  for (const key of [item.title, item.description]) {
    if (key !== undefined && !isMessageKey(key)) {
      throw new Error(
        `[VitNode navigation] The navigation item "${item.id}" has the title or description ${JSON.stringify(key)}. Both are message keys, such as "@acme/blog.nav.posts".`,
      );
    }
  }
  if (!isNavActionItem(item) && !isValidNavigationHref(item.href)) {
    throw new Error(
      `[VitNode navigation] The navigation item "${item.id}" needs an href that starts with "/" or "https://".`,
    );
  }

  return item;
}

/**
 * Checks a plugin's `navigation`: item ids are unique, and every header action
 * is an action item listed in `items`.
 *
 * @throws With the plugin id and the item at fault.
 */
export const assertPluginNavigation = (
  pluginId: string,
  navigation: PluginNavigation | undefined,
): void => {
  const ids = new Set<string>();
  for (const item of navigation?.items ?? []) {
    if (ids.has(item.id)) {
      throw new Error(
        `[VitNode navigation] The plugin "${pluginId}" lists the navigation item "${item.id}" twice.`,
      );
    }
    ids.add(item.id);
  }
  const items = new Set<NavItemDefinition>(navigation?.items);
  for (const action of navigation?.headerActions ?? []) {
    if (!isNavActionItem(action)) {
      throw new Error(
        `[VitNode navigation] The plugin "${pluginId}" puts "${(action as NavItemDefinition).id}" in headerActions, which takes action items only.`,
      );
    }
    if (!items.has(action)) {
      throw new Error(
        `[VitNode navigation] The plugin "${pluginId}" puts "${action.id}" in headerActions without listing it in navigation.items.`,
      );
    }
  }
};
