import type { ConversationKind, NotificationMode } from "@/contract/values";

import { DEFAULT_NOTIFICATION_MODE } from "@/contract/values";

/** What alerts apply right now: a temporary mute first, then the member's own setting, then the default. */
export const effectiveNotificationMode = (
  kind: ConversationKind,
  member: {
    mutedUntil: Date | null;
    notificationMode: NotificationMode | null;
  },
  now: Date = new Date(),
): NotificationMode =>
  member.mutedUntil !== null && member.mutedUntil > now
    ? "none"
    : (member.notificationMode ?? DEFAULT_NOTIFICATION_MODE[kind]);
