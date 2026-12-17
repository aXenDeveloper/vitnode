import type { LucideIcon } from "lucide-react";

import {
  BadgeCheckIcon,
  BellIcon,
  DatabaseIcon,
  KeyRoundIcon,
  LinkIcon,
  MonitorSmartphoneIcon,
  ShieldCheckIcon,
  SparklesIcon,
  UserRoundIcon,
} from "lucide-react";

import type { SettingsNavKey } from "./settings-nav";

export const SETTINGS_NAV_ICONS: Record<SettingsNavKey, LucideIcon> = {
  ai: SparklesIcon,
  devices: MonitorSmartphoneIcon,
  memberships: BadgeCheckIcon,
  notifications: BellIcon,
  overview: UserRoundIcon,
  privacy: DatabaseIcon,
  security: KeyRoundIcon,
  sso: LinkIcon,
  standing: ShieldCheckIcon,
};
