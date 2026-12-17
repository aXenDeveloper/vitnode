import {
  AtSignIcon,
  BanIcon,
  BellIcon,
  ClipboardCheckIcon,
  ClockIcon,
  FileTextIcon,
  FingerprintIcon,
  KeyRoundIcon,
  LinkIcon,
  LockIcon,
  type LucideIcon,
  MegaphoneIcon,
  MonitorSmartphoneIcon,
  ReplyIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  ShieldIcon,
  ShieldOffIcon,
  SmartphoneIcon,
  SmilePlusIcon,
  UnlinkIcon,
  UserRoundIcon,
  UsersIcon,
} from "lucide-react";

const TYPE_ICONS: Record<string, LucideIcon> = {
  "core.account_suspended": BanIcon,
  "core.admin_message": MegaphoneIcon,
  "core.mention": AtSignIcon,
  "core.mfa_app_changed": SmartphoneIcon,
  "core.mfa_disabled": ShieldOffIcon,
  "core.mfa_enabled": ShieldCheckIcon,
  "core.mfa_locked": LockIcon,
  "core.mfa_recovery_code_used": KeyRoundIcon,
  "core.new_device_sign_in": MonitorSmartphoneIcon,
  "core.passkey_added": FingerprintIcon,
  "core.passkey_removed": FingerprintIcon,
  "core.password_changed": KeyRoundIcon,
  "core.reaction_received": SmilePlusIcon,
  "core.sso_connected": LinkIcon,
  "core.sso_disconnected": UnlinkIcon,
  "core.suspension_revoked": ShieldCheckIcon,
  "core.warning_issued": ShieldAlertIcon,
  "core.warning_revoked": ShieldCheckIcon,
};

const SUFFIX_ICONS: [suffix: string, icon: LucideIcon][] = [
  ["_reply", ReplyIcon],
  ["_pending", ClockIcon],
  ["_decision", ClipboardCheckIcon],
];

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  account: UserRoundIcon,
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
}): LucideIcon =>
  TYPE_ICONS[type] ??
  SUFFIX_ICONS.find(([suffix]) => type.endsWith(suffix))?.[1] ??
  CATEGORY_ICONS[category] ??
  BellIcon;
