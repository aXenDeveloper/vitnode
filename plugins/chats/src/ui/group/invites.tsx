import type { ContentPublicPerson } from "@vitnode/api/content/public-person";

import {
  PaperPlaneTiltIcon,
  UserPlusIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Avatar } from "@vitnode/core/components/avatar";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vitnode/core/components/ui/dialog";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import { UserFormat } from "@vitnode/core/components/user-format";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";

import type { Conversation } from "@/contract/conversations";

import { cancelInvite, inviteToGroup } from "@/client/api";
import { useChatsErrorText } from "@/client/error-text";
import { chatsKeys, groupInvitesQueryOptions } from "@/client/queries";
import { useViewerId } from "@/client/viewer";
import { displayName } from "@/ui/inbox/conversation-label";

import { PartError, PeopleSkeleton } from "./load-state";
import { MemberPicker } from "./member-picker";
import { useGroupAction } from "./use-group-action";

const InviteForm = ({
  conversation,
  isSending,
  onDone,
  setIsSending,
}: {
  conversation: Conversation;
  isSending: boolean;
  onDone: () => void;
  setIsSending: (isSending: boolean) => void;
}) => {
  const t = useTranslations("@vitnode/chats.group.invites");
  const errorText = useChatsErrorText();
  const queryClient = useQueryClient();
  const viewerId = useViewerId() ?? 0;
  const [people, setPeople] = React.useState<ContentPublicPerson[]>([]);
  const seats =
    (conversation.maxMembers ?? Infinity) - conversation.memberCount;

  const submit = async () => {
    setIsSending(true);
    try {
      const { invited, refused } = await inviteToGroup(
        conversation.id,
        people.map(person => person.id),
      );
      if (invited.length === 0) {
        toast.error(t("none_sent"), { description: t("none_sent_desc") });
      } else if (refused.length > 0) {
        toast.warning(t("partly"), {
          description: t("partly_desc", {
            refused: refused.length,
            sent: invited.length,
          }),
        });
      } else {
        toast.success(t("sent"), {
          description: t("sent_desc", { count: invited.length }),
        });
      }
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: chatsKeys.invites(viewerId, conversation.id),
        }),
        queryClient.invalidateQueries({
          queryKey: chatsKeys.contacts(viewerId),
        }),
      ]);
      if (invited.length > 0) onDone();
    } catch (error) {
      toast.error(t("none_sent"), { description: errorText(error) });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <MemberPicker
        conversationId={conversation.id}
        max={seats}
        onChange={setPeople}
        people={people}
      />
      <DialogFooter>
        <DialogCancel disabled={isSending} />
        <Button
          disabled={people.length === 0}
          isLoading={isSending}
          onClick={() => void submit()}
        >
          <PaperPlaneTiltIcon aria-hidden="true" weight="duotone" />
          {people.length === 0
            ? t("send_none")
            : t("send", { count: people.length })}
        </Button>
      </DialogFooter>
    </div>
  );
};

const OpenInvites = ({ conversation }: { conversation: Conversation }) => {
  const t = useTranslations("@vitnode/chats.group.invites");
  const format = useFormatter();
  const viewerId = useViewerId() ?? 0;
  const run = useGroupAction(conversation.id);
  const query = useQuery(groupInvitesQueryOptions(viewerId, conversation.id));

  if (query.isPending) return <PeopleSkeleton rows={1} />;
  if (query.isError) {
    return (
      <PartError
        isRetrying={query.isFetching}
        onRetry={() => void query.refetch()}
        text={t("load_error")}
      />
    );
  }
  const { invites, people } = query.data;
  if (invites.length === 0) return null;

  return (
    <ul className="flex flex-col">
      {invites.map(invite => {
        const person = people[invite.inviteeId];
        if (!person) return null;
        const name = displayName(person);

        return (
          <li className="flex min-h-13 items-center gap-3 py-1" key={invite.id}>
            <Avatar alt="" size={36} user={person} />
            <div className="flex min-w-0 flex-1 flex-col">
              <UserFormat
                className="truncate text-sm font-medium"
                link
                user={person}
              />
              <span className="text-muted-foreground truncate text-xs">
                {t("expires", {
                  time: format.dateTime(new Date(invite.expiresAt), {
                    dateStyle: "medium",
                  }),
                })}
              </span>
            </div>
            <TooltipWithContent text={t("cancel")}>
              <Button
                aria-label={t("cancel_for", { name })}
                className="pointer-coarse:size-11"
                onClick={() =>
                  void run(
                    async () => await cancelInvite(conversation.id, invite.id),
                    {
                      description: t("cancelled_desc", { name }),
                      title: t("cancelled"),
                    },
                  )
                }
                size="icon-sm"
                variant="ghost"
              >
                <XIcon aria-hidden="true" />
              </Button>
            </TooltipWithContent>
          </li>
        );
      })}
    </ul>
  );
};

/** Open invitations of a group and the way to send more. Only for its owner and admins. */
export const InvitesSection = ({
  conversation,
}: {
  conversation: Conversation;
}) => {
  const t = useTranslations("@vitnode/chats.group.invites");
  const [isOpen, setIsOpen] = React.useState(false);
  const [isSending, setIsSending] = React.useState(false);
  const { maxMembers, memberCount } = conversation;
  const isFull = maxMembers !== null && memberCount >= maxMembers;

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{t("title")}</h3>
        {conversation.capabilities.canInvite ? (
          <Button
            onClick={() => {
              setIsOpen(true);
            }}
            size="sm"
            variant="outline"
          >
            <UserPlusIcon aria-hidden="true" weight="duotone" />
            {t("invite")}
          </Button>
        ) : null}
      </div>
      {isFull ? (
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {t("full", { max: maxMembers })}
        </p>
      ) : null}
      <OpenInvites conversation={conversation} />
      <Dialog
        onOpenChange={next => {
          if (!isSending) setIsOpen(next);
        }}
        open={isOpen}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("invite")}</DialogTitle>
            <DialogDescription>{t("invite_desc")}</DialogDescription>
          </DialogHeader>
          <InviteForm
            conversation={conversation}
            isSending={isSending}
            onDone={() => {
              setIsOpen(false);
            }}
            setIsSending={setIsSending}
          />
        </DialogContent>
      </Dialog>
    </section>
  );
};
