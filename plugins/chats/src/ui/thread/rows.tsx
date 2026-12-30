import { LockSimpleIcon } from "@phosphor-icons/react/ssr";
import { Marker, MarkerContent } from "@vitnode/core/components/ui/marker";
import { useFormatter, useLocale, useNow, useTranslations } from "use-intl";

import type { Conversation } from "@/contract/conversations";

import { ConversationAvatar } from "../inbox/conversation-avatar";
import { useThread } from "./thread-context";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** “Today”, “Yesterday” or the date. */
export const DayRow = ({ date }: { date: string }) => {
  const format = useFormatter();
  const locale = useLocale();
  const now = useNow({ updateInterval: HOUR_MS });
  const day = new Date(date);
  const midnight = (value: Date) => new Date(value).setHours(0, 0, 0, 0);
  const daysAgo = Math.round((midnight(now) - midnight(day)) / DAY_MS);
  const label =
    daysAgo === 0 || daysAgo === 1
      ? new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(
          -daysAgo,
          "day",
        )
      : format.dateTime(day, {
          day: "numeric",
          month: "long",
          weekday: daysAgo < 7 ? "long" : undefined,
          year: day.getFullYear() === now.getFullYear() ? undefined : "numeric",
        });

  return (
    <div className="flex justify-center py-2">
      <time
        className="text-muted-foreground text-xs font-medium first-letter:uppercase"
        dateTime={date}
      >
        {label}
      </time>
    </div>
  );
};

export const UnreadRow = ({ children }: { children?: React.ReactNode }) => {
  const t = useTranslations("@vitnode/chats.thread");

  return (
    <div className="flex flex-col gap-2 py-2">
      <Marker tone="info" variant="separator">
        <MarkerContent>{t("unread")}</MarkerContent>
      </Marker>
      {children}
    </div>
  );
};

export const StartRow = ({
  conversation,
  name,
}: {
  conversation: Conversation;
  name: string;
}) => {
  const t = useTranslations("@vitnode/chats.thread.start");
  const { people } = useThread();
  const isPartial = conversation.kind === "group" && !conversation.shareHistory;

  return (
    <div className="flex flex-col items-center gap-2 px-4 pt-6 pb-3 text-center">
      <ConversationAvatar
        conversation={conversation}
        people={people}
        size={48}
      />
      <p className="text-muted-foreground text-sm text-balance">
        {conversation.kind === "global"
          ? t("global")
          : t(conversation.kind, { name })}
      </p>
      {isPartial && (
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
          <LockSimpleIcon aria-hidden className="size-3.5" weight="duotone" />
          {t("group_partial")}
        </p>
      )}
    </div>
  );
};
