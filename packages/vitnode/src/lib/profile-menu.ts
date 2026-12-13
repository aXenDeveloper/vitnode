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

/** What a plugin adds to member profiles. */
export interface PluginProfile {
  /**
   * Items in the "…" menu on another member's profile, above Ignore and
   * Block. Shown only to signed-in members looking at someone else's
   * profile; core's items come last, then each plugin's in the order of
   * `buildConfig({ plugins })`, above them.
   */
  menuItems?: ProfileMenuItemDefinition[];
}

/**
 * Declares an item for the "…" menu on member profiles. Give it exactly one
 * of `href`, `onSelect` or `dialog`, and register it in `buildPlugin({
 * profile: { menuItems } })`.
 *
 * @example
 * ```tsx
 * import { defineProfileMenuItem } from "@vitnode/core/lib/plugin";
 * import { FlagIcon } from "lucide-react";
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

export const isProfileMenuDialogItem = (
  item: ProfileMenuItemDefinition,
): item is ProfileMenuDialogItem => "dialog" in item;

export const isProfileMenuLinkItem = (
  item: ProfileMenuItemDefinition,
): item is ProfileMenuLinkItem => "href" in item;

/** @throws When the plugin lists a menu item id twice. */
export const assertPluginProfile = (
  pluginId: string,
  profile: PluginProfile | undefined,
): void => {
  const ids = new Set<string>();
  for (const item of profile?.menuItems ?? []) {
    if (ids.has(item.id)) {
      throw new Error(
        `[VitNode profile] The plugin "${pluginId}" lists the profile menu item "${item.id}" twice.`,
      );
    }
    ids.add(item.id);
  }
};
