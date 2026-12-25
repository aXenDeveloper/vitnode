import type { ChatsPreferences } from "@/contract/settings";
import type { ConversationKind, NotificationMode } from "@/contract/values";

import { isInQuietHours } from "@/api/lib/policy";

/** Everything that decides whether new messages of one conversation interrupt the member. */
export interface AlertFacts {
  /** At least one of them mentions the member. */
  hasMention: boolean;
  /** The newest message is the member's own, removed, or a system line. */
  isSettled: boolean;
  /** Some tab of this browser shows the conversation with the focus in it. */
  isViewed: boolean;
  kind: ConversationKind;
  mode: NotificationMode;
  now: Date;
  preferences: Pick<ChatsPreferences, "dndUntil" | "quietHours">;
  timeZone: string;
}

/** The minute of the day in a time zone; the browser's own if the zone is unknown to it. */
export const minuteOfDay = (date: Date, timeZone: string): number => {
  const read = (zone?: string): number => {
    const parts = new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      hourCycle: "h23",
      minute: "numeric",
      timeZone: zone,
    }).formatToParts(date);
    const value = (type: "hour" | "minute") =>
      Number(parts.find(part => part.type === type)?.value ?? 0);

    return value("hour") * 60 + value("minute");
  };
  try {
    return read(timeZone);
  } catch {
    return read();
  }
};

/**
 * Whether to alert. The order is the promise made to members: a mute wins over
 * a mention, quiet time over both, and only then does it matter where they are
 * looking. Losing the focus therefore never brings a muted chat back.
 */
export const shouldAlert = (facts: AlertFacts): boolean => {
  if (facts.isSettled) return false;
  if (facts.mode === "none") return false;
  if (facts.mode === "mentions" && !facts.hasMention) return false;
  const { dndUntil, quietHours } = facts.preferences;
  if (dndUntil && new Date(dndUntil) > facts.now) return false;
  if (isInQuietHours(minuteOfDay(facts.now, facts.timeZone), quietHours)) {
    return false;
  }

  return !facts.isViewed;
};
