import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import {
  BellIcon,
  DatabaseIcon,
  DevicesIcon,
  KeyIcon,
  LinkIcon,
  SealCheckIcon,
  ShieldCheckIcon,
  SparkleIcon,
  UserIcon,
} from "@phosphor-icons/react/ssr";

import { lineIcon } from "@/lib/line-icon";

import type { SettingsNavKey } from "./settings-nav";

export const SETTINGS_NAV_ICONS: Record<SettingsNavKey, PhosphorIcon> = {
  ai: SparkleIcon,
  devices: DevicesIcon,
  memberships: SealCheckIcon,
  notifications: BellIcon,
  overview: UserIcon,
  privacy: DatabaseIcon,
  security: KeyIcon,
  sso: lineIcon(LinkIcon),
  standing: ShieldCheckIcon,
};
