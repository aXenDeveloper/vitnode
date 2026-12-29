import type React from "react";

import type { NavigationIcon } from "./navigation";

/** The member whose profile is open, and the signed-in member looking at it. */
export interface ProfileMenuContext {
  user: {
    id: number;
    name: string;
    /** The `/users/{nameCode}` segment. */
    nameCode: string;
  };
  /** The signed-in viewer's id; never `user.id`. */
  viewerId: number;
}

/** What a profile menu item's dialog is given. */
export interface ProfileMenuDialogProps extends ProfileMenuContext {
  onOpenChange: (open: boolean) => void;
  open: boolean;
}

interface ProfileMenuItemBase<Id extends string> {
  icon: NavigationIcon;
  /** Unique within the plugin. */
  id: Id;
  /**
   * Message namespaces the item's dialog renders with, such as
   * `@acme/reports.profile`. The title's namespace and `core.global` are
   * always loaded.
   */
  messages?: string[];
  /** A message key (`namespace.name`) for the label. */
  title: string;
  /** `destructive` paints the item red, like Block. Defaults to `default`. */
  variant?: "default" | "destructive";
  /**
   * Hides the item for this profile when it returns `false`. Called while
   * the menu renders, so keep it synchronous and cheap.
   */
  visible?: (context: ProfileMenuContext) => boolean;
}

/** An item that opens a page. */
export interface ProfileMenuLinkItem<
  Id extends string = string,
> extends ProfileMenuItemBase<Id> {
  /** The path to open, such as `/messages/new?to=${user.nameCode}`. */
  href: (context: ProfileMenuContext) => string;
}

/** An item that runs code straight away, such as a quick toggle. */
export interface ProfileMenuActionItem<
  Id extends string = string,
> extends ProfileMenuItemBase<Id> {
  onSelect: (context: ProfileMenuContext) => Promise<void> | void;
}

/**
 * An item that opens a dialog, such as a confirmation or a short form. Core
 * mounts the dialog the first time the item is picked and keeps it mounted
 * so it can animate out.
 */
export interface ProfileMenuDialogItem<
  Id extends string = string,
> extends ProfileMenuItemBase<Id> {
  dialog: React.ComponentType<ProfileMenuDialogProps>;
}

export type ProfileMenuItemDefinition<Id extends string = string> =
  | ProfileMenuActionItem<Id>
  | ProfileMenuDialogItem<Id>
  | ProfileMenuLinkItem<Id>;

/**
 * What every profile tab and slot component is given: the member whose
 * profile is open and who is looking at it.
 */
export interface ProfileExtensionProps {
  /** The viewer is looking at their own profile. */
  isOwner: boolean;
  user: ProfileMenuContext["user"];
  /** The signed-in viewer's id, or `null` for a guest. */
  viewerId: null | number;
}

/**
 * Loads the component, usually `() => import("./profile/topics-tab")`. Core
 * calls it only when the component is about to render, so its code (and any
 * data it fetches) stays out of the profile until then.
 */
export type ProfileComponentLoader = () => Promise<{
  default: React.ComponentType<ProfileExtensionProps>;
}>;

interface ProfileExtensionBase<Id extends string> {
  id: Id;
  /** See {@link ProfileComponentLoader}. */
  load: ProfileComponentLoader;
  /**
   * Message namespaces the component renders with, such as
   * `@acme/reviews.profile`. `core.global` is always loaded.
   */
  messages?: string[];
  /**
   * Hides it for this profile when it returns `false`. Called while the
   * profile renders, so keep it synchronous and cheap.
   */
  visible?: (props: ProfileExtensionProps) => boolean;
}

/**
 * A tab on member profiles, after core's **Timeline** (always first and the
 * default). Only the open tab mounts: its code loads the first time someone
 * opens it, and the URL keeps it as `?tab={id}`.
 */
export interface ProfileTabDefinition<
  Id extends string = string,
> extends ProfileExtensionBase<Id> {
  icon?: NavigationIcon;
  /**
   * The `?tab=` value: lowercase letters, digits and dashes, unique across
   * plugins (prefix it with your plugin's name, like `reviews-received`).
   * `timeline` is core's.
   */
  id: Id;
  /** A message key (`namespace.name`) for the tab's label. */
  title: string;
}

/**
 * A block a plugin adds to member profiles: beside the member's name
 * (`title`), above the timeline (`header`) or at the end of the profile
 * card's sections (`sidebar`). Slots render on every visit, but their code
 * loads in its own chunk.
 */
export interface ProfileSlotDefinition<
  Id extends string = string,
> extends ProfileExtensionBase<Id> {
  /**
   * Shown while the slot's code loads. Give it the slot's final size, so
   * nothing below moves when the slot arrives. Renders nothing by default.
   */
  pending?: React.ComponentType;
}

/** What a plugin adds to member profiles. */
export interface PluginProfile {
  /**
   * Blocks above the timeline (and its tabs), in the order of
   * `buildConfig({ plugins })`. Declare each with `defineProfileSlot`.
   */
  header?: ProfileSlotDefinition[];
  /**
   * Items in the "…" menu on another member's profile, above Ignore and
   * Block. Shown only to signed-in members looking at someone else's
   * profile; core's items come last, then each plugin's in the order of
   * `buildConfig({ plugins })`, above them.
   */
  menuItems?: ProfileMenuItemDefinition[];
  /**
   * Sections at the end of the profile card, after **About** and **Other
   * roles** (shown only when the member has secondary roles). Use
   * `ProfileSidebarSection` from `@vitnode/core/tanstack/profile` to match
   * core's sections. Declare each with `defineProfileSlot`.
   */
  sidebar?: ProfileSlotDefinition[];
  /**
   * Tabs after core's **Timeline**, in the order of
   * `buildConfig({ plugins })`. Declare each with `defineProfileTab`.
   */
  tabs?: ProfileTabDefinition[];
  /**
   * Blocks at the end of the name row, right of the member's name, handle
   * and headline; they wrap under the name when the row runs out of room.
   * Meant for one compact control or badge each, such as a button. Hidden on
   * the profile of a member who blocked the viewer. Declare each with
   * `defineProfileSlot`.
   */
  title?: ProfileSlotDefinition[];
}

/**
 * Declares an item for the "…" menu on member profiles. Give it exactly one
 * of `href`, `onSelect` or `dialog`, and register it in `buildPlugin({
 * profile: { menuItems } })`.
 *
 * @example
 * ```tsx
 * import { defineProfileMenuItem } from "@vitnode/core/lib/plugin";
 * import { FlagIcon } from "@phosphor-icons/react/ssr";
 *
 * export const reportMemberItem = defineProfileMenuItem({
 *   dialog: ReportMemberDialog,
 *   icon: FlagIcon,
 *   id: "report",
 *   messages: ["@acme/reports.dialog"],
 *   title: "@acme/reports.profile_menu.report",
 * });
 * ```
 */
export const defineProfileMenuItem = <const Id extends string>(
  item: ProfileMenuItemDefinition<Id>,
): ProfileMenuItemDefinition<Id> => item;

/**
 * Declares a tab for member profiles; register it in `buildPlugin({ profile:
 * { tabs } })`. Its component loads only when someone opens the tab.
 *
 * @example
 * ```tsx
 * import { defineProfileTab } from "@vitnode/core/lib/plugin";
 * import { StarIcon } from "@phosphor-icons/react/ssr";
 *
 * export const reviewsTab = defineProfileTab({
 *   icon: StarIcon,
 *   id: "reviews",
 *   load: async () => await import("./reviews-tab"),
 *   messages: ["@acme/reviews.profile"],
 *   title: "@acme/reviews.profile.tab",
 * });
 * ```
 */
export const defineProfileTab = <const Id extends string>(
  tab: ProfileTabDefinition<Id>,
): ProfileTabDefinition<Id> => tab;

/**
 * Declares a block for member profiles; register it in `buildPlugin({
 * profile: { title } })` (beside the name), `profile: { header }` (above the
 * timeline) or `profile: { sidebar }` (in the profile card).
 *
 * @example
 * ```tsx
 * import { defineProfileSlot } from "@vitnode/core/lib/plugin";
 *
 * export const ratingSlot = defineProfileSlot({
 *   id: "rating",
 *   load: async () => await import("./rating-section"),
 *   messages: ["@acme/reviews.profile"],
 * });
 * ```
 */
export const defineProfileSlot = <const Id extends string>(
  slot: ProfileSlotDefinition<Id>,
): ProfileSlotDefinition<Id> => slot;

/** Core's own tab, always first and the default. */
export const PROFILE_TIMELINE_TAB = "timeline";

const PROFILE_TAB_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A tab id a plugin may use: lowercase letters, digits and dashes, and not core's `timeline`. */
export const isPluginProfileTabId = (id: string): boolean =>
  id !== PROFILE_TIMELINE_TAB && PROFILE_TAB_ID.test(id);

export const isProfileMenuDialogItem = (
  item: ProfileMenuItemDefinition,
): item is ProfileMenuDialogItem => "dialog" in item;

export const isProfileMenuLinkItem = (
  item: ProfileMenuItemDefinition,
): item is ProfileMenuLinkItem => "href" in item;

const assertUniqueIds = (
  pluginId: string,
  kind: string,
  items: readonly { id: string }[] | undefined,
): void => {
  const ids = new Set<string>();
  for (const item of items ?? []) {
    if (ids.has(item.id)) {
      throw new Error(
        `[VitNode profile] The plugin "${pluginId}" lists the profile ${kind} "${item.id}" twice.`,
      );
    }
    ids.add(item.id);
  }
};

/**
 * @throws When the plugin lists a menu item, tab or slot id twice, or a tab
 * id is `timeline` or not lowercase letters, digits and dashes.
 */
export const assertPluginProfile = (
  pluginId: string,
  profile: PluginProfile | undefined,
): void => {
  assertUniqueIds(pluginId, "menu item", profile?.menuItems);
  assertUniqueIds(pluginId, "tab", profile?.tabs);
  assertUniqueIds(pluginId, "title slot", profile?.title);
  assertUniqueIds(pluginId, "header slot", profile?.header);
  assertUniqueIds(pluginId, "sidebar slot", profile?.sidebar);
  for (const tab of profile?.tabs ?? []) {
    if (!isPluginProfileTabId(tab.id)) {
      throw new Error(
        `[VitNode profile] The plugin "${pluginId}" has a profile tab with the id "${tab.id}". Use lowercase letters, digits and dashes; "${PROFILE_TIMELINE_TAB}" is core's.`,
      );
    }
  }
};
