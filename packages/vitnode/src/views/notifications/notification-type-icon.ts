import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import {
  ArrowBendUpLeftIcon,
  AtIcon,
  BellIcon,
  ClipboardTextIcon,
  ClockIcon,
  DeviceMobileIcon,
  DevicesIcon,
  FileTextIcon,
  FingerprintIcon,
  KeyIcon,
  LinkBreakIcon,
  LinkIcon,
  LockIcon,
  MegaphoneIcon,
  ProhibitIcon,
  ShieldCheckIcon,
  ShieldIcon,
  ShieldSlashIcon,
  ShieldWarningIcon,
  SmileyStickerIcon,
  UserIcon,
  UsersIcon,
} from "@phosphor-icons/react/ssr";

import { lineIcon } from "@/lib/line-icon";

const TYPE_ICONS: Record<string, PhosphorIcon> = {
  "core.account_suspended": ProhibitIcon,
  "core.admin_message": MegaphoneIcon,
  "core.mention": AtIcon,
  "core.mfa_app_changed": DeviceMobileIcon,
  "core.mfa_disabled": ShieldSlashIcon,
  "core.mfa_enabled": ShieldCheckIcon,
  "core.mfa_locked": LockIcon,
  "core.mfa_recovery_code_used": KeyIcon,
  "core.new_device_sign_in": DevicesIcon,
  "core.passkey_added": lineIcon(FingerprintIcon),
  "core.passkey_removed": lineIcon(FingerprintIcon),
  "core.password_changed": KeyIcon,
  "core.reaction_received": SmileyStickerIcon,
  "core.sso_connected": lineIcon(LinkIcon),
  "core.sso_disconnected": lineIcon(LinkBreakIcon),
  "core.suspension_revoked": ShieldCheckIcon,
  "core.warning_issued": ShieldWarningIcon,
  "core.warning_revoked": ShieldCheckIcon,
};

const SUFFIX_ICONS: [suffix: string, icon: PhosphorIcon][] = [
  ["_reply", lineIcon(ArrowBendUpLeftIcon)],
  ["_pending", ClockIcon],
  ["_decision", ClipboardTextIcon],
];

const CATEGORY_ICONS: Record<string, PhosphorIcon> = {
  account: UserIcon,
  content: FileTextIcon,
  moderation: ShieldIcon,
  social: UsersIcon,
  system: BellIcon,
};

export const notificationTypeIcon = ({
  category,
  type,
}: {
  category: string;
  type: string;
}): PhosphorIcon =>
  TYPE_ICONS[type] ??
  SUFFIX_ICONS.find(([suffix]) => type.endsWith(suffix))?.[1] ??
  CATEGORY_ICONS[category] ??
  BellIcon;
