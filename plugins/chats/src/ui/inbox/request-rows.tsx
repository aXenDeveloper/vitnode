import type { ContentPublicPerson } from "@vitnode/api/content/public-person";

import { CheckIcon, XIcon } from "@phosphor-icons/react/ssr";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { ConversationSummary, Invite } from "@/contract/conversations";
import type { ChatPeople } from "@/contract/messages";

import {
  acceptInvite,
  acceptRequest,
  declineInvite,
  declineRequest,
} from "@/client/api";
import { useChatsErrorText } from "@/client/error-text";
import { chatsKeys, refreshInbox } from "@/client/queries";

import { ConversationAvatar } from "./conversation-avatar";
import { useConversationLabels, useListTime } from "./conversation-label";

interface Answering {
  accept: () => Promise<{ id: number }>;
  decline: () => Promise<unknown>;
  onAccepted?: (conversationId: number) => void;
  texts: Record<
    | "accept"
    | "acceptLabel"
    | "accepted"
    | "acceptedDesc"
    | "decline"
    | "declineLabel"
    | "declined"
    | "declinedDesc"
    | "failed",
    string
  >;
  viewerId: number;
}

/** Both kinds of row: answer, say so, refresh the lists; an accepted one opens. */
const Answers = ({
  accept,
  decline,
  onAccepted,
  texts,
  viewerId,
}: Answering) => {
  const queryClient = useQueryClient();
  const errorText = useChatsErrorText();
  const answer = useMutation({
    mutationFn: async (isAccepted: boolean) => {
      if (isAccepted) return (await accept()).id;
      await decline();

      return null;
    },
    onError: error => {
      toast.error(texts.failed, { description: errorText(error) });
    },
    onSettled: async () => {
      await Promise.all([
        refreshInbox(queryClient, viewerId),
        queryClient.invalidateQueries({
          queryKey: chatsKeys.contactStates(viewerId),
        }),
      ]);
    },
    onSuccess: id => {
      if (id === null) {
        toast.success(texts.declined, { description: texts.declinedDesc });

        return;
      }
      toast.success(texts.accepted, { description: texts.acceptedDesc });
      onAccepted?.(id);
    },
  });
  const isAccepting = answer.isPending && answer.variables;
  const isDeclining = answer.isPending && !answer.variables;

  return (
    // The last button has no visible edge, so its padding may reach into the row's.
    <div className="-me-3 flex flex-wrap gap-1">
      <Button
        aria-label={texts.acceptLabel}
        disabled={isDeclining}
        isLoading={isAccepting}
        onClick={() => answer.mutate(true)}
        size="sm"
        variant="secondary"
      >
        <CheckIcon aria-hidden="true" />
        {texts.accept}
      </Button>
      <Button
        aria-label={texts.declineLabel}
        disabled={isAccepting}
        isLoading={isDeclining}
        onClick={() => answer.mutate(false)}
        size="sm"
        variant="ghost"
      >
        <XIcon aria-hidden="true" />
        {texts.decline}
      </Button>
    </div>
  );
};

const PendingRow = ({
  avatar,
  children,
  name,
  text,
  time,
}: {
  avatar: React.ReactNode;
  children: React.ReactNode;
  name: string;
  text: string;
  time: string;
}) => {
  const listTime = useListTime();

  return (
    <article className="flex gap-3 rounded-md px-2 py-2.5">
      {avatar}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <p className="flex items-baseline gap-2 text-sm leading-5">
            <span className="min-w-0 truncate font-semibold">{name}</span>
            <time
              className="text-muted-foreground ms-auto shrink-0 text-xs tabular-nums"
              dateTime={time}
            >
              {listTime(time)}
            </time>
          </p>
          <p className="text-muted-foreground line-clamp-3 text-sm leading-relaxed wrap-anywhere">
            {text}
          </p>
        </div>
        {children}
      </div>
    </article>
  );
};

/** A first message from a member who may not write to the viewer directly. */
export const RequestRow = ({
  conversation,
  onOpen,
  people,
  viewerId,
}: {
  conversation: ConversationSummary;
  onOpen?: (conversationId: number) => void;
  people: ChatPeople;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.inbox.request");
  const { nameOf, previewOf } = useConversationLabels();
  const name = nameOf(conversation, people);

  return (
    <PendingRow
      avatar={
        <ConversationAvatar
          conversation={conversation}
          people={people}
          size={40}
        />
      }
      name={name}
      text={previewOf(conversation, people, viewerId)}
      time={conversation.lastMessageAt}
    >
      <Answers
        accept={async () => await acceptRequest(conversation.id)}
        decline={async () => await declineRequest(conversation.id)}
        onAccepted={onOpen}
        texts={{
          accept: t("accept_short"),
          acceptLabel: t("accept"),
          accepted: t("accepted"),
          acceptedDesc: t("accepted_desc", { name }),
          decline: t("decline_short"),
          declineLabel: t("decline"),
          declined: t("declined"),
          declinedDesc: t("declined_desc", { name }),
          failed: t("failed"),
        }}
        viewerId={viewerId}
      />
    </PendingRow>
  );
};

/** An invitation to a group. */
export const InviteRow = ({
  invite,
  inviter,
  onOpen,
  viewerId,
}: {
  invite: Invite;
  inviter?: ContentPublicPerson;
  onOpen?: (conversationId: number) => void;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.inbox.invite");
  const { personName } = useConversationLabels();
  const name = invite.groupName;
  const people: ChatPeople = inviter ? { [invite.inviterId]: inviter } : {};

  return (
    <PendingRow
      avatar={
        <ConversationAvatar
          conversation={{
            avatarUrl: invite.groupAvatarUrl,
            kind: "group",
            name,
            peerId: null,
          }}
          people={people}
          size={40}
        />
      }
      name={name}
      text={t("from", {
        count: invite.memberCount,
        name: personName(invite.inviterId, people),
      })}
      time={invite.createdAt}
    >
      <Answers
        accept={async () => await acceptInvite(invite.id)}
        decline={async () => await declineInvite(invite.id)}
        onAccepted={onOpen}
        texts={{
          accept: t("accept_short"),
          acceptLabel: t("accept"),
          accepted: t("accepted"),
          acceptedDesc: t("accepted_desc", { name }),
          decline: t("decline_short"),
          declineLabel: t("decline"),
          declined: t("declined"),
          declinedDesc: t("declined_desc", { name }),
          failed: t("failed"),
        }}
        viewerId={viewerId}
      />
    </PendingRow>
  );
};
