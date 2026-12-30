import {
  ToastCloseButton,
  ToastMessage,
} from "@vitnode/core/components/ui/sonner";
import { toast } from "sonner";

import { onRevoked } from "@/client/live-store";
import { onViewerChange } from "@/client/viewer";

import { ConversationAvatar } from "../inbox/conversation-avatar";

const MAX_TOASTS = 3;
const DURATION_MS = 7000;

type Position = NonNullable<
  NonNullable<Parameters<typeof toast.custom>[1]>["position"]
>;

/** Everything a toast shows, already translated: it renders outside the page's providers. */
export interface MessageToast {
  avatar: Pick<
    React.ComponentProps<typeof ConversationAvatar>,
    "conversation" | "people"
  >;
  conversationId: number;
  description: string;
  /** Its label, the action, and nothing else: no toast marks anything read by itself. */
  onMarkRead?: () => void;
  onOpen: () => void;
  position: Position;
  texts: { close: string; markRead: string; open: string };
  title: string;
}

/** Conversations with a toast on screen, oldest first, and how many messages each stands for. */
const shown = new Map<number, number>();
const idOf = (conversationId: number): string => `chats-${conversationId}`;

/** How many messages the conversation's toast on screen already stands for. */
export const toastCount = (conversationId: number): number =>
  shown.get(conversationId) ?? 0;

/** Takes a conversation's toast away, such as once it is on screen itself. */
export const dismissMessageToast = (conversationId: number): void => {
  if (!shown.delete(conversationId)) return;
  toast.dismiss(idOf(conversationId));
};

/** Shows a conversation's toast, or puts the newer message into the one on screen. */
export const showMessageToast = (item: MessageToast, count: number): void => {
  const { conversationId } = item;
  shown.delete(conversationId);
  shown.set(conversationId, count);
  const oldest = shown.keys().next().value;
  if (shown.size > MAX_TOASTS && oldest !== undefined) {
    dismissMessageToast(oldest);
  }

  const act = (action: () => void) => () => {
    dismissMessageToast(conversationId);
    action();
  };
  const forget = (): void => {
    shown.delete(conversationId);
  };

  toast.custom(
    () => (
      <>
        <ToastMessage
          actions={[
            {
              label: item.texts.open,
              onClick: act(item.onOpen),
              variant: "secondary",
            },
            ...(item.onMarkRead
              ? [
                  {
                    label: item.texts.markRead,
                    onClick: act(item.onMarkRead),
                    variant: "outline" as const,
                  },
                ]
              : []),
          ]}
          avatar={<ConversationAvatar {...item.avatar} size={40} />}
          description={
            <span className="line-clamp-2 wrap-anywhere">
              {item.description}
            </span>
          }
          title={item.title}
        />
        <ToastCloseButton
          aria-label={item.texts.close}
          onClick={act(() => {})}
        />
      </>
    ),
    {
      duration: DURATION_MS,
      id: idOf(conversationId),
      onAutoClose: forget,
      onDismiss: forget,
      position: item.position,
    },
  );
};

// They hold names and text of private conversations.
onViewerChange(() => {
  for (const conversationId of [...shown.keys()]) {
    dismissMessageToast(conversationId);
  }
});

// So do they for someone who was just removed from one.
onRevoked(revoked => {
  for (const conversationId of revoked) dismissMessageToast(conversationId);
});
