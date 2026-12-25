import { useQueryClient } from "@tanstack/react-query";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { IncomingMessage } from "@/client/live";
import type { Conversation } from "@/contract/conversations";
import type { ViewerProfile } from "@/contract/settings";

import { patchSummary, reportDelivered } from "@/client/acks";
import { shouldAlert } from "@/client/alerts";
import { acknowledge } from "@/client/api";
import { dockState, openConversation } from "@/client/dock-store";
import { isViewing } from "@/client/focus";
import { panelState, setPanelState } from "@/client/panel-store";
import {
  conversationQueryOptions,
  profileQueryOptions,
  refreshInbox,
} from "@/client/queries";
import { electTab, joinTabs } from "@/client/tabs";
import { boundViewer } from "@/client/viewer";

import { displayName } from "../inbox/conversation-label";
import { showMessageToast, toastCount } from "./message-toasts";

/** Messages this much older than the freshest seen are a backlog, not news. */
const STALE_MS = 60_000;
const QUIET_MS = 250;
const MAX_WAIT_MS = 1000;
/** Below this the dock's windows reach up to where toasts stack. */
const SHARED_CORNER_HEIGHT = 680;

/** New messages of one conversation that wait to be shown together. */
interface Batch {
  count: number;
  firstAt: number;
  hasMention: boolean;
  isAnyVisible: boolean;
  isViewed: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

/** The corner nothing of chats covers. */
const freePosition = (): "top-left" | "top-right" => {
  const { isOpen, side } = panelState();
  if (isOpen) return side === "right" ? "top-left" : "top-right";
  const hasWindow = dockState().windows.some(item => !item.isMinimized);

  return hasWindow && window.innerHeight < SHARED_CORNER_HEIGHT
    ? "top-left"
    : "top-right";
};

const initials = (name: string): string =>
  name.trim().slice(0, 2).toUpperCase();

/**
 * Tells the member about new messages: a toast in the tab they use, or a
 * notification of the browser when no tab is showing and they turned it on.
 * One event alerts once per browser, and what an alert says is read over HTTP,
 * so it is only ever what the member may read.
 */
export const useNotifier = (
  viewerId: number,
): ((message: IncomingMessage) => void) => {
  const t = useTranslations("@vitnode/chats.toast");
  const queryClient = useQueryClient();
  const batches = React.useRef(new Map<number, Batch>());
  const clockOffset = React.useRef(Number.POSITIVE_INFINITY);

  React.useEffect(() => joinTabs(), []);
  React.useEffect(() => {
    const waiting = batches.current;

    return () => {
      for (const { timer } of waiting.values()) clearTimeout(timer);
      waiting.clear();
    };
  }, []);

  const markRead = async (conversation: Conversation): Promise<void> => {
    const { id, lastSequence } = conversation;
    try {
      await acknowledge(id, { readSequence: lastSequence });
      patchSummary(queryClient, viewerId, id, item => ({
        ...item,
        unreadCount: 0,
        unreadMentions: 0,
      }));
    } catch {
      toast.error(t("mark_failed"), { description: t("mark_failed_desc") });
    }
    await refreshInbox(queryClient, viewerId);
  };

  const present = (
    conversation: Conversation,
    batch: Batch,
    { preferences }: ViewerProfile,
  ): void => {
    const { id, kind, lastMessage, people } = conversation;
    const sender = people[lastMessage?.senderId ?? 0];
    const senderName = sender ? displayName(sender) : t("deleted_member");
    const isDirect = kind === "direct";
    const title = isDirect
      ? senderName
      : kind === "global"
        ? t("global")
        : (conversation.name ?? "");
    const count = toastCount(id) + batch.count;

    const describe = (): string => {
      if (!preferences.toastPreviews) {
        if (batch.hasMention) return t("mention");

        return t("new_messages", { count });
      }
      const preview =
        lastMessage?.preview ??
        (lastMessage?.hasFiles ? t("attachment") : t("new_message"));

      return isDirect ? preview : t("from", { name: senderName, preview });
    };
    const description = describe();
    const avatarUrl = isDirect
      ? (sender?.avatarUrl ?? undefined)
      : (conversation.avatarUrl ?? undefined);
    const open = (): void => {
      // Toasts hand the focus back to where it was once it leaves them. That has
      // to happen first, or it would be taken from what opens now.
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      if (kind === "global") setPanelState({ isOpen: true });
      else openConversation(id);
    };

    if (batch.isAnyVisible) {
      showMessageToast(
        {
          avatar: { alt: "", fallback: initials(title), src: avatarUrl },
          conversationId: id,
          description:
            count > 1 && preferences.toastPreviews
              ? t("and_more", { count: count - 1, preview: description })
              : description,
          onMarkRead:
            kind === "global" ? undefined : () => void markRead(conversation),
          onOpen: open,
          position: freePosition(),
          texts: {
            close: t("dismiss"),
            markRead: t("mark_read"),
            open: kind === "global" ? t("open_global") : t("reply"),
          },
          title,
        },
        count,
      );

      return;
    }

    if (
      !preferences.browserNotifications ||
      typeof Notification === "undefined" ||
      Notification.permission !== "granted"
    ) {
      return;
    }
    try {
      const notification = new Notification(title, {
        body: description,
        icon: avatarUrl,
        tag: `vitnode-chats-${id}`,
      });
      notification.addEventListener("click", () => {
        window.focus();
        open();
        notification.close();
      });
    } catch {
      // Some phones only allow them from a service worker.
    }
  };

  const flush = async (conversationId: number, batch: Batch): Promise<void> => {
    batches.current.delete(conversationId);
    try {
      const [conversation, profile] = await Promise.all([
        queryClient.query({
          ...conversationQueryOptions(viewerId, conversationId),
          staleTime: 0,
        }),
        queryClient.query(profileQueryOptions(viewerId)),
      ]);
      if (boundViewer() !== viewerId) return;
      const { kind, lastMessage, viewer } = conversation;
      if (kind !== "global" && lastMessage) {
        reportDelivered(conversationId, lastMessage.sequence);
      }
      const isAlert = shouldAlert({
        hasMention: batch.hasMention,
        isSettled:
          !lastMessage ||
          lastMessage.isDeleted ||
          lastMessage.system !== null ||
          lastMessage.senderId === viewerId ||
          (kind !== "global" && conversation.unreadCount === 0),
        isViewed: batch.isViewed || isViewing(conversationId, kind),
        kind,
        mode: viewer.notificationMode,
        now: new Date(),
        preferences: profile.preferences,
        timeZone: profile.timeZone,
      });
      if (isAlert) present(conversation, batch, profile);
    } catch {
      // Access ended or the server is out of reach: the badge tells later.
    }
  };

  const receive = async (message: IncomingMessage): Promise<void> => {
    const { conversationId, eventId, isMention, kind, sentAt } = message;
    const offset = Date.now() - new Date(sentAt).getTime();
    clockOffset.current = Math.min(clockOffset.current, offset);
    if (offset - clockOffset.current > STALE_MS) return;
    const verdict = await electTab(
      viewerId,
      eventId,
      isViewing(conversationId, kind),
    );
    if (!verdict || boundViewer() !== viewerId) return;

    const now = Date.now();
    const waiting = batches.current.get(conversationId);
    clearTimeout(waiting?.timer);
    const batch: Batch = {
      count: (waiting?.count ?? 0) + 1,
      firstAt: waiting?.firstAt ?? now,
      hasMention: isMention || (waiting?.hasMention ?? false),
      // The latest answer of the tabs is the one that counts.
      isAnyVisible: verdict.isAnyVisible,
      isViewed: verdict.isViewed,
    };
    batch.timer = setTimeout(
      () => void flush(conversationId, batch),
      Math.max(0, Math.min(QUIET_MS, batch.firstAt + MAX_WAIT_MS - now)),
    );
    batches.current.set(conversationId, batch);
  };

  return message => void receive(message);
};
