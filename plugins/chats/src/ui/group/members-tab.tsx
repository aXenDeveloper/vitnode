import type { ContentPublicPerson } from "@vitnode/api/content/public-person";

import {
  ChatCircleIcon,
  CrownIcon,
  DotsThreeIcon,
  ShieldCheckIcon,
  ShieldSlashIcon,
  UserMinusIcon,
} from "@phosphor-icons/react/ssr";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Avatar } from "@vitnode/core/components/avatar";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vitnode/core/components/ui/dropdown-menu";
import { UserFormat } from "@vitnode/core/components/user-format";
import React from "react";
import { useTranslations } from "use-intl";

import type {
  Conversation,
  ConversationMember,
} from "@/contract/conversations";

import { removeMember, setMemberRole, transferGroup } from "@/client/api";
import { openMember } from "@/client/dock-store";
import { membersQueryOptions, peopleOf } from "@/client/queries";
import { useViewerId } from "@/client/viewer";
import { displayName } from "@/ui/inbox/conversation-label";

import { InvitesSection } from "./invites";
import { LoadMore, PartError, PeopleSkeleton } from "./load-state";
import { useGroupAction } from "./use-group-action";

type Asking = "remove" | "transfer";

const MemberActions = ({
  conversation,
  member,
  person,
}: {
  conversation: Conversation;
  member: ConversationMember;
  person: ContentPublicPerson;
}) => {
  const t = useTranslations("@vitnode/chats.group.members");
  const run = useGroupAction(conversation.id);
  const [asking, setAsking] = React.useState<Asking | null>(null);
  // Keeps the words of a dialog that is fading out.
  const [shown, setShown] = React.useState<Asking>("remove");
  const name = displayName(person);
  const isOwner = conversation.viewer.role === "owner";
  const canManage = conversation.capabilities.canManageGroup;
  const canRemove = canManage && (isOwner || member.role === "member");

  const ask = (next: Asking) => {
    setShown(next);
    setAsking(next);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              aria-label={t("actions", { name })}
              className="pointer-coarse:size-11"
              size="icon-sm"
              variant="ghost"
            />
          }
        >
          <DotsThreeIcon aria-hidden="true" weight="bold" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem
            onClick={() => {
              openMember(person.id);
            }}
          >
            <ChatCircleIcon aria-hidden="true" weight="duotone" />
            {t("message")}
          </DropdownMenuItem>
          {canManage && isOwner ? (
            <>
              <DropdownMenuItem
                onClick={() => {
                  const role = member.role === "admin" ? "member" : "admin";
                  void run(
                    async () =>
                      await setMemberRole(conversation.id, person.id, role),
                    {
                      description: t(`role_changed_${role}`, { name }),
                      title: t("role_changed"),
                    },
                  );
                }}
              >
                {member.role === "admin" ? (
                  <ShieldSlashIcon aria-hidden="true" weight="duotone" />
                ) : (
                  <ShieldCheckIcon aria-hidden="true" weight="duotone" />
                )}
                {t(member.role === "admin" ? "make_member" : "make_admin")}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  ask("transfer");
                }}
              >
                <CrownIcon aria-hidden="true" weight="duotone" />
                {t("transfer")}
              </DropdownMenuItem>
            </>
          ) : null}
          {canRemove ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => {
                  ask("remove");
                }}
                variant="destructive"
              >
                <UserMinusIcon aria-hidden="true" weight="duotone" />
                {t("remove")}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmActionAlertDialog
        description={t(`${shown}_desc`)}
        onOpenChange={open => {
          if (!open) setAsking(null);
        }}
        onSubmit={async ({ onClose }) => {
          const done =
            shown === "remove"
              ? await run(
                  async () => await removeMember(conversation.id, person.id),
                  {
                    description: t("removed_desc", { name }),
                    title: t("removed"),
                  },
                )
              : await run(
                  async () => await transferGroup(conversation.id, person.id),
                  {
                    description: t("transferred_desc", { name }),
                    title: t("transferred"),
                  },
                );
          if (done) onClose();
        }}
        open={asking !== null}
        submitVariant={shown === "remove" ? "destructive" : "default"}
        textSubmit={t(`${shown}_submit`)}
        title={t(`${shown}_title`, { name })}
      />
    </>
  );
};

/** A group's members with their roles, and its open invitations for those who manage it. */
export const MembersTab = ({
  conversation,
}: {
  conversation: Conversation;
}) => {
  const t = useTranslations("@vitnode/chats.group.members");
  const viewerId = useViewerId() ?? 0;
  const query = useInfiniteQuery(
    membersQueryOptions(viewerId, conversation.id),
  );
  const people = peopleOf(query.data?.pages);
  const members = query.data?.pages.flatMap(page => page.members) ?? [];

  return (
    <div className="flex flex-col gap-6">
      {conversation.viewer.role === "member" ? null : (
        <InvitesSection conversation={conversation} />
      )}
      <section className="flex flex-col gap-1">
        <h3 className="text-sm font-semibold">{t("title")}</h3>
        {query.isPending ? (
          <PeopleSkeleton />
        ) : query.isError && members.length === 0 ? (
          <PartError
            isRetrying={query.isFetching}
            onRetry={() => void query.refetch()}
            text={t("load_error")}
          />
        ) : (
          <>
            <ul className="flex flex-col">
              {members.map(member => {
                const person = people[member.userId];
                if (!person) return null;

                return (
                  <li
                    className="flex min-h-13 items-center gap-3 py-1"
                    key={member.userId}
                  >
                    <Avatar alt="" size={36} user={person} />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
                        <UserFormat className="truncate" link user={person} />
                        {member.userId === viewerId ? (
                          <span className="text-muted-foreground shrink-0 text-xs font-normal">
                            {t("you")}
                          </span>
                        ) : null}
                      </span>
                      <span className="text-muted-foreground truncate text-xs">
                        @{person.nameCode}
                      </span>
                    </div>
                    {member.role === "member" ? null : (
                      <Badge variant="secondary">
                        {t(`role.${member.role}`)}
                      </Badge>
                    )}
                    {member.userId === viewerId ||
                    member.role === "owner" ? null : (
                      <MemberActions
                        conversation={conversation}
                        member={member}
                        person={person}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
            <LoadMore query={query} />
          </>
        )}
      </section>
    </div>
  );
};
