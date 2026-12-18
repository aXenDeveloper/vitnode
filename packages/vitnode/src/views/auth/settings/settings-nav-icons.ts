import type { PhosphorIcon } from "@/components/ui/phosphor";

import { BellIcon } from "@/icons/bell";
import { DatabaseIcon } from "@/icons/database";
import { DevicesIcon } from "@/icons/devices";
import { KeyIcon } from "@/icons/key";
import { LinkIcon } from "@/icons/link";
import { SealCheckIcon } from "@/icons/seal-check";
import { ShieldCheckIcon } from "@/icons/shield-check";
import { SparkleIcon } from "@/icons/sparkle";
import { UserIcon } from "@/icons/user";

import type { SettingsNavKey } from "./settings-nav";

export const SETTINGS_NAV_ICONS: Record<SettingsNavKey, PhosphorIcon> = {
  ai: SparkleIcon,
  devices: DevicesIcon,
  memberships: SealCheckIcon,
  notifications: BellIcon,
  overview: UserIcon,
  privacy: DatabaseIcon,
  security: KeyIcon,
  sso: LinkIcon,
  standing: ShieldCheckIcon,
};
