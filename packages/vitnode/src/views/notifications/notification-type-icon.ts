import type { PhosphorIcon } from "@/components/ui/phosphor";

import { ArrowBendUpLeftIcon } from "@/icons/arrow-bend-up-left";
import { AtIcon } from "@/icons/at";
import { BellIcon } from "@/icons/bell";
import { ClipboardTextIcon } from "@/icons/clipboard-text";
import { ClockIcon } from "@/icons/clock";
import { DeviceMobileIcon } from "@/icons/device-mobile";
import { DevicesIcon } from "@/icons/devices";
import { FileTextIcon } from "@/icons/file-text";
import { FingerprintIcon } from "@/icons/fingerprint";
import { KeyIcon } from "@/icons/key";
import { LinkIcon } from "@/icons/link";
import { LinkBreakIcon } from "@/icons/link-break";
import { LockIcon } from "@/icons/lock";
import { MegaphoneIcon } from "@/icons/megaphone";
import { ProhibitIcon } from "@/icons/prohibit";
import { ShieldIcon } from "@/icons/shield";
import { ShieldCheckIcon } from "@/icons/shield-check";
import { ShieldSlashIcon } from "@/icons/shield-slash";
import { ShieldWarningIcon } from "@/icons/shield-warning";
import { SmileyStickerIcon } from "@/icons/smiley-sticker";
import { UserIcon } from "@/icons/user";
import { UsersIcon } from "@/icons/users";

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
  "core.passkey_added": FingerprintIcon,
  "core.passkey_removed": FingerprintIcon,
  "core.password_changed": KeyIcon,
  "core.reaction_received": SmileyStickerIcon,
  "core.sso_connected": LinkIcon,
  "core.sso_disconnected": LinkBreakIcon,
  "core.suspension_revoked": ShieldCheckIcon,
  "core.warning_issued": ShieldWarningIcon,
  "core.warning_revoked": ShieldCheckIcon,
};

const SUFFIX_ICONS: [suffix: string, icon: PhosphorIcon][] = [
  ["_reply", ArrowBendUpLeftIcon],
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
