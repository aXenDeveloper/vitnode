import type { ContentPublicPerson } from "@vitnode/api/content/public-person";

import React from "react";
import { useFormatter, useNow, useTranslations } from "use-intl";

import type { ConversationSummary } from "@/contract/conversations";
import type { ChatPeople } from "@/contract/messages";

const DAY_MS = 86_400_000;

export const displayName = (person: ContentPublicPerson): string =>
  person.fullName ?? person.name;

/** The namespace the hooks here need loaded. */
export const useConversationLabels = () => {
  const t = useTranslations("@vitnode/chats.inbox.row");

  return React.useMemo(() => {
    const personName = (id: null | number, people: ChatPeople): string => {
      const person = id === null ? undefined : people[id];

      return person ? displayName(person) : t("deleted_member");
    };

    return {
      /** The other member of a direct conversation, or the group's name. */
      nameOf: (
        conversation: Pick<ConversationSummary, "kind" | "name" | "peerId">,
        people: ChatPeople,
      ): string =>
        conversation.kind === "direct"
          ? personName(conversation.peerId, people)
          : (conversation.name ?? ""),
      personName,
      /** One line about the newest message, the way its reader may see it. */
      previewOf: (
        { kind, lastMessage }: ConversationSummary,
        people: ChatPeople,
        viewerId: number,
      ): string => {
        if (!lastMessage) return t("no_messages");
        if (lastMessage.system) {
          const key = `system.${lastMessage.system}` as Parameters<typeof t>[0];

          return t.has(key) ? t(key) : t("no_messages");
        }
        if (lastMessage.isDeleted) return t("deleted");
        const preview =
          lastMessage.preview ??
          (lastMessage.hasFiles ? t("attachment") : t("no_messages"));
        if (lastMessage.senderId === viewerId) return t("you", { preview });

        return kind === "direct"
          ? preview
          : t("from", {
              name: personName(lastMessage.senderId, people),
              preview,
            });
      },
    };
  }, [t]);
};

/** "14:05" today, "Yesterday", the weekday within a week, then the date. */
export const useListTime = (): ((iso: string) => string) => {
  const t = useTranslations("@vitnode/chats.inbox.row");
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });

  return React.useCallback(
    (iso: string) => {
      const date = new Date(iso);
      const midnight = new Date(now);
      midnight.setHours(0, 0, 0, 0);
      if (date >= midnight) {
        return format.dateTime(date, { hour: "numeric", minute: "numeric" });
      }
      const daysAgo = Math.ceil((midnight.getTime() - date.getTime()) / DAY_MS);
      if (daysAgo <= 1) return t("yesterday");
      if (daysAgo < 7) return format.dateTime(date, { weekday: "short" });

      return format.dateTime(date, {
        day: "numeric",
        month: "short",
        year: date.getFullYear() === now.getFullYear() ? undefined : "2-digit",
      });
    },
    [format, now, t],
  );
};
