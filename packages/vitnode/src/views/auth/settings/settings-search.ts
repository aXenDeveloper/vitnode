import type { SettingsNavItem, SettingsNavKey } from "./settings-nav";

/**
 * What the settings search finds besides the admin's notification types. Keys
 * are under `core.auth.settings`; `section` is the `SettingsGroup` the result
 * opens. `needs` hides a setting the site has switched off.
 */
export const SETTINGS_SEARCH_INDEX = [
  {
    description: "overview.editProfileDesc",
    page: "overview",
    section: "profile",
    title: "overview.editProfile",
  },
  {
    description: "overview.personalDesc",
    page: "overview",
    section: "personal",
    title: "overview.personalTitle",
  },
  {
    description: "overview.regionDesc",
    page: "overview",
    section: "region",
    title: "overview.timeZone",
  },
  { page: "overview", section: "account", title: "overview.nickname" },
  { page: "overview", section: "account", title: "overview.email" },
  { page: "overview", section: "account", title: "overview.role" },
  {
    description: "overview.autoTranslateDesc",
    needs: "translation",
    page: "overview",
    section: "translation",
    title: "overview.autoTranslate",
  },
  { page: "devices", section: "this-device", title: "devices.current_device" },
  {
    description: "devices.others_desc",
    page: "devices",
    section: "other-devices",
    title: "devices.other_devices",
  },
  {
    page: "memberships",
    section: "memberships",
    title: "nav.memberships",
  },
  {
    description: "two_factor.desc",
    page: "security",
    section: "two-factor",
    title: "two_factor.title",
  },
  {
    description: "passkeys.desc",
    needs: "passkeys",
    page: "security",
    section: "passkeys",
    title: "passkeys.title",
  },
  {
    description: "sso.desc",
    needs: "sso",
    page: "sso",
    section: "sign-in-accounts",
    title: "sso.groups.accounts",
  },
  {
    description: "notifications.channels.list.desc",
    page: "notifications",
    section: "channels",
    title: "notifications.channels.list.title",
  },
  {
    description: "notifications.channels.push.desc",
    page: "notifications",
    section: "channels",
    title: "notifications.channels.push.title",
  },
  {
    description: "notifications.channels.sound.desc",
    page: "notifications",
    section: "channels",
    title: "notifications.channels.sound.title",
  },
  {
    page: "notifications",
    section: "channels",
    title: "notifications.channels.email.title",
  },
  {
    description: "notifications.follow.auto_follow_desc",
    page: "notifications",
    section: "following",
    title: "notifications.follow.auto_follow",
  },
  {
    description: "notifications.follow.in_app_desc",
    page: "notifications",
    section: "following",
    title: "notifications.follow.in_app",
  },
  {
    description: "notifications.follow.email_desc",
    page: "notifications",
    section: "following",
    title: "notifications.follow.email",
  },
  {
    description: "notifications.member_follows.desc",
    page: "notifications",
    section: "followed-members",
    title: "notifications.member_follows.title",
  },
  { page: "ai", section: "ai-points", title: "ai.overview.title" },
  {
    description: "ai.desc",
    page: "ai",
    section: "ai-features",
    title: "ai.features.title",
  },
  { page: "standing", section: "standing", title: "nav.standing" },
  {
    description: "overview.browseAnonymouslyDesc",
    page: "privacy",
    section: "visibility",
    title: "overview.browseAnonymously",
  },
  {
    description: "member_follows.allow_desc",
    page: "privacy",
    section: "followers",
    title: "member_follows.allow",
  },
  {
    description: "member_follows.show_desc",
    page: "privacy",
    section: "followers",
    title: "member_follows.show",
  },
  {
    description: "blocks.desc",
    page: "privacy",
    section: "blocks",
    title: "blocks.title",
  },
  {
    description: "privacy.export.desc",
    page: "privacy",
    section: "export",
    title: "privacy.export.title",
  },
  {
    description: "privacy.delete.what",
    page: "privacy",
    section: "delete",
    title: "privacy.delete.title",
  },
] as const satisfies readonly {
  description?: string;
  needs?: SettingsSearchNeed;
  page: SettingsNavKey;
  section: string;
  title: string;
}[];

/** Optional features whose settings are only found while they are on. */
export type SettingsSearchNeed = "passkeys" | "sso" | "translation";

/** One translated setting the search can find. */
export interface SettingsSearchEntry {
  description?: null | string;
  /** Unique in the list. */
  id: string;
  page: SettingsNavKey;
  section: string;
  title: string;
}

export interface SettingsSearchGroup {
  entries: SettingsSearchEntry[];
  item: SettingsNavItem;
}

/**
 * The settings whose title or description contains `query`, grouped by page in
 * sidebar order. A query that matches a page's own name keeps the whole page.
 */
export const searchSettings = ({
  entries,
  items,
  labelOf,
  query,
}: {
  entries: readonly SettingsSearchEntry[];
  items: readonly SettingsNavItem[];
  labelOf: (page: SettingsNavKey) => string;
  query: string;
}): SettingsSearchGroup[] => {
  const needle = query.trim().toLowerCase();
  const matches = (text: null | string | undefined) =>
    !!text && text.toLowerCase().includes(needle);

  return items
    .map(item => ({
      entries: entries.filter(
        entry =>
          entry.page === item.key &&
          (matches(labelOf(item.key)) ||
            matches(entry.title) ||
            matches(entry.description)),
      ),
      item,
    }))
    .filter(group => group.entries.length > 0);
};
