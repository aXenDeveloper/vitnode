import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import type { SanctionType } from "@vitnode/api/lib/moderation/warnings";

import {
  HourglassMediumIcon,
  ProhibitIcon,
  ShieldWarningIcon,
} from "@phosphor-icons/react/ssr";

/** One icon per kind of sanction, wherever one is shown. */
export const SANCTION_ICONS: Record<SanctionType, PhosphorIcon> = {
  content_approval: HourglassMediumIcon,
  posting_restriction: ProhibitIcon,
  suspension: ShieldWarningIcon,
};
