import type { ContentPublicPerson } from "@vitnode/api/content/public-person";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Avatar } from "@vitnode/core/components/avatar";
import { useCoarsePointer } from "@vitnode/core/hooks/use-coarse-pointer";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { Capabilities, Conversation } from "@/contract/conversations";
import type { ContentReference, SendMessageInput } from "@/contract/messages";

import { startDirect } from "@/client/api";
import { moveDraft, readDraft, useDraft, writeDraft } from "@/client/drafts";
import { useChatsErrorText } from "@/client/error-text";
import {
  chatsKeys,
  contactStateQueryOptions,
  refreshInbox,
  useViewerProfile,
} from "@/client/queries";

import { EMPTY_BODY, trimBody } from "../composer/body";
import { Composer } from "../composer/composer";
import { NOT_SHARED } from "../message/avatar-props";
import { newClientId } from "./client-id";
import { personName } from "./thread-context";
import { WriteNotice } from "./thread-notice";

/** Before the server has answered; it checks the length again when sending. */
const FALLBACK_LENGTH = 2000;

export interface NewThreadProps {
  /** The page the first message is about, unless the draft already has one. */
  context?: ContentReference;
  /** The first message is sent: show its conversation instead. */
  onCreated: (conversation: Conversation) => void;
  /** Names the member. Without it the texts stay general. */
  person?: ContentPublicPerson;
  userId: number;
}

const capabilitiesFor = (maxLength: number): Capabilities => ({
  aiBlock: null,
  aiScope: null,
  canDeleteAny: false,
  canInvite: false,
  canManageGroup: false,
  canMentionAll: false,
  canPin: false,
  canReact: false,
  canReopen: false,
  canSchedule: false,
  canSummarize: false,
  canTranslate: false,
  canUpload: false,
  canWrite: true,
  isTextOnly: true,
  maxFileMb: 0,
  maxLength,
  writeBlock: null,
});

export const NewThreadView = ({
  context,
  onCreated,
  person,
  userId,
  viewerId,
}: NewThreadProps & { viewerId: number }) => {
  const t = useTranslations("@vitnode/chats.thread");
  const tComposer = useTranslations("@vitnode/chats.composer");
  const errorText = useChatsErrorText();
  const isCoarse = useCoarsePointer();
  const queryClient = useQueryClient();
  const profile = useViewerProfile().data;
  const state = useQuery(contactStateQueryOptions(viewerId, userId)).data
    ?.state;
  const target = React.useMemo(() => ({ memberId: userId }), [userId]);
  const [isContextRemoved, setIsContextRemoved] = React.useState(false);
  const about =
    useDraft(target)?.context ?? (isContextRemoved ? null : (context ?? null));
  const [isSending, setIsSending] = React.useState(false);
  // Sending the same message again after a lost answer must not send it twice.
  const lastTry = React.useRef<null | { clientId: string; content: string }>(
    null,
  );
  const maxLength = profile?.limits.maxLength ?? FALLBACK_LENGTH;
  const capabilities = React.useMemo(
    () => capabilitiesFor(maxLength),
    [maxLength],
  );
  const name = person && personName(person);

  const send = async (body: SendMessageInput["body"]) => {
    const content = JSON.stringify([body, about]);
    if (lastTry.current?.content !== content) {
      lastTry.current = { clientId: newClientId(), content };
    }
    setIsSending(true);
    try {
      const { conversation } = await startDirect({
        message: { body, clientId: lastTry.current.clientId, context: about },
        userId,
      });
      // What changed while the message was on its way was not sent: it goes along.
      const left = readDraft(target);
      const isBodySent =
        JSON.stringify(trimBody(left?.body ?? null) ?? EMPTY_BODY) ===
        JSON.stringify(body);
      const unsent = {
        body: isBodySent ? null : (left?.body ?? null),
        context: left?.context === about ? null : (left?.context ?? null),
      };
      writeDraft(target, unsent.body || unsent.context ? unsent : null);
      moveDraft(userId, conversation.id);
      queryClient.setQueryData(
        chatsKeys.conversation(viewerId, conversation.id),
        conversation,
      );
      void refreshInbox(queryClient, viewerId);
      onCreated(conversation);
    } catch (error) {
      toast.error(t("state.failed"), { description: errorText(error) });
      setIsSending(false);
    }
  };

  return (
    <div className="bg-card text-card-foreground flex h-full min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col items-center justify-end gap-2 overflow-y-auto overscroll-contain px-6 py-4 text-center">
        {person && <Avatar alt="" size={48} user={person} {...NOT_SHARED} />}
        <p className="text-muted-foreground text-sm text-balance">
          {name ? t("start.new", { name }) : t("empty.desc")}
        </p>
        {name && state === "request" && (
          <p className="text-muted-foreground text-xs text-balance">
            {t("start.request", { name })}
          </p>
        )}
      </div>
      {state === "unavailable" ? (
        <WriteNotice
          block="unavailable"
          canReopen={false}
          conversationId={0}
          viewerId={viewerId}
        />
      ) : (
        <Composer
          autoFocus={!isCoarse}
          capabilities={capabilities}
          conversation={null}
          edit={null}
          hasContext={about !== null}
          isBusy={isSending}
          label={name ? tComposer("label", { name }) : tComposer("placeholder")}
          onRemoveContext={() => {
            setIsContextRemoved(true);
            const draft = readDraft(target);
            writeDraft(
              target,
              draft?.body ? { ...draft, context: null } : null,
            );
          }}
          onSend={({ body }) => void send(body)}
          profile={profile}
          target={target}
          viewerId={viewerId}
        />
      )}
    </div>
  );
};
