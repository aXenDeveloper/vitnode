import type { SettingsNavKey } from "@/views/auth/settings/settings-nav";

export const SETTINGS_NAMESPACES = [
  "ai_actions",
  "core.auth.settings",
  "core.global",
  "core.profile.images",
  "core.profile.memberSince",
  "core.profile_fields",
] as const;

export type { SettingsNavKey };

export const MEMBERSHIPS_NAMESPACES = [
  ...SETTINGS_NAMESPACES,
  "core.memberships",
] as const;
