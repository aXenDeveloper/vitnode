import type React from "react";

/**
 * A component a plugin adds to a place in core. Its code loads in its own
 * chunk, the first time the place renders it. A slot that throws or fails to
 * load renders nothing; the page around it keeps working.
 */
export interface PluginSlotDefinition<Props extends object> {
  /** Unique within the plugin and the place. */
  id: string;
  /** Loads the component, usually `async () => await import("./my-slot")`. */
  load: () => Promise<{ default: React.ComponentType<Props> }>;
  /**
   * Message namespaces the component renders with, such as
   * `@acme/reviews.profile`. `core.global` is always loaded.
   */
  messages?: string[];
  /**
   * Shown while the code loads. Give it the slot's final size, so nothing
   * around it moves. Renders nothing by default.
   */
  pending?: React.ComponentType;
}

/** What {@link LayoutOverlayDefinition.visible} decides by. */
export interface LayoutOverlayContext {
  /** The open page's path, without the locale prefix. */
  pathname: string;
  /** The signed-in member's id, or `null` for a guest. */
  viewerId: null | number;
}

/** What a layout overlay's component is given. */
export interface LayoutOverlayProps {
  /** The signed-in member's id, or `null` for a guest. */
  viewerId: null | number;
}

/**
 * UI that stays on every public page while the visitor moves around, such as
 * a player or a chat dock.
 *
 * - Browser only: nothing is server rendered, so cached pages stay the same
 *   for everyone.
 * - Mounted again when the member signs in, out or switches accounts, and
 *   unmounted when they leave the public layout (AdminCP, blank pages). Keep
 *   state that has to survive that outside the component, and undo
 *   subscriptions in effect cleanups.
 * - Portal fixed elements to `document.body`: an open bottom drawer transforms
 *   the page, which would move them with it.
 */
export interface LayoutOverlayDefinition extends PluginSlotDefinition<LayoutOverlayProps> {
  /**
   * Return `false` to keep the overlay, and its code, off the page. Called on
   * every render of the layout, so keep it synchronous and cheap. Shown to
   * everyone by default, guests included.
   */
  visible?: (context: LayoutOverlayContext) => boolean;
}

/** Persistent UI a plugin adds to the public layout. */
export interface PluginLayout {
  overlays?: LayoutOverlayDefinition[];
}

/** The page behind a share button, named the way content targets are. */
export interface ShareContent {
  id: string;
  pluginId: string;
  type: string;
}

/** What a share target's component is given. */
export interface ShareTargetProps {
  /** What is shared, when the button belongs to a known content item. */
  content?: ShareContent;
  /** Closes the share menu. Call it once the link is on its way. */
  onShared: () => void;
  title: string;
  /** The absolute link, in the reader's language. */
  url: string;
}

/**
 * An entry in the share menu (`SharePopover`), under the network links. Its
 * component renders the button. The menu unmounts it on `onShared`, so a
 * dialog it opens belongs in a layout overlay.
 */
export interface ShareTargetDefinition extends PluginSlotDefinition<ShareTargetProps> {
  /** Return `false` to leave the entry out. Keep it synchronous and cheap. */
  visible?: (context: { viewerId: null | number }) => boolean;
}

/** What a plugin adds to the share menu. */
export interface PluginShare {
  targets?: ShareTargetDefinition[];
}

/** What a settings section's component is given. */
export interface SettingsSectionProps {
  /** The signed-in member whose settings are open. */
  viewerId: number;
}

/**
 * A section on one of the member's settings pages. Build it from
 * `SettingsGroup` and `SettingsRow` in
 * `@vitnode/core/views/auth/settings/settings-group`.
 */
export type SettingsSectionDefinition =
  PluginSlotDefinition<SettingsSectionProps>;

/** Sections a plugin adds to the member's settings. */
export interface PluginSettings {
  /** On **Settings → Privacy & data**, after core's own privacy choices. */
  privacy?: SettingsSectionDefinition[];
}

const assertUniqueIds = (
  pluginId: string,
  kind: string,
  items: readonly { id: string }[] | undefined,
): void => {
  const ids = new Set<string>();
  for (const { id } of items ?? []) {
    if (ids.has(id)) {
      throw new Error(
        `[VitNode plugin] The plugin "${pluginId}" lists the ${kind} "${id}" twice.`,
      );
    }
    ids.add(id);
  }
};

/** @throws When the plugin lists an overlay, share target or settings section id twice. */
export const assertPluginSlots = (
  pluginId: string,
  {
    layout,
    settings,
    share,
  }: { layout?: PluginLayout; settings?: PluginSettings; share?: PluginShare },
): void => {
  assertUniqueIds(pluginId, "layout overlay", layout?.overlays);
  assertUniqueIds(pluginId, "share target", share?.targets);
  assertUniqueIds(pluginId, "privacy section", settings?.privacy);
};
