import type { ContentPublicPerson } from "@vitnode/api/content/public-person";

import {
  ChatCircleIcon,
  DotsThreeIcon,
  MicrophoneIcon,
  MicrophoneSlashIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Avatar } from "@vitnode/core/components/avatar";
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
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { unsilenceMember } from "@/client/api";
import { openMember } from "@/client/dock-store";
import { useChatsErrorText } from "@/client/error-text";
import { globalParticipantsQueryOptions } from "@/client/queries";
import { useViewerId } from "@/client/viewer";
import { PartEmpty, PartError, PeopleSkeleton } from "@/ui/group/load-state";
import { displayName } from "@/ui/inbox/conversation-label";

import { SilenceDialog } from "./silence-dialog";

const PersonMenu = ({
  canSilence,
  person,
}: {
  canSilence: boolean;
  person: ContentPublicPerson;
}) => {
  const t = useTranslations("@vitnode/chats.global");
  const errorText = useChatsErrorText();
  const [isSilencing, setIsSilencing] = React.useState(false);
  const name = displayName(person);

  const unsilence = async () => {
    try {
      await unsilenceMember(person.id);
      toast.success(t("silence.ended"), {
        description: t("silence.ended_desc", { name }),
      });
    } catch (error) {
      toast.error(t("silence.end_failed"), { description: errorText(error) });
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              aria-label={t("participants.manage", { name })}
              className="pointer-coarse:size-11"
              size="icon-sm"
              variant="ghost"
            />
          }
        >
          <DotsThreeIcon aria-hidden="true" weight="bold" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem
            onClick={() => {
              openMember(person.id);
            }}
          >
            <ChatCircleIcon aria-hidden="true" weight="duotone" />
            {t("participants.message")}
          </DropdownMenuItem>
          {canSilence ? (
            <>
              <DropdownMenuItem onClick={() => void unsilence()}>
                <MicrophoneIcon aria-hidden="true" weight="duotone" />
                {t("participants.unsilence")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => {
                  setIsSilencing(true);
                }}
                variant="destructive"
              >
                <MicrophoneSlashIcon aria-hidden="true" weight="duotone" />
                {t("participants.silence")}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {canSilence ? (
        <SilenceDialog
          onOpenChange={setIsSilencing}
          open={isSilencing}
          person={person}
        />
      ) : null}
    </>
  );
};

/**
 * Who wrote in the global chat lately. The server lists only members whose
 * presence the viewer may see; it never says who has read anything.
 */
export const Participants = ({ canSilence }: { canSilence: boolean }) => {
  const t = useTranslations("@vitnode/chats.global.participants");
  const viewerId = useViewerId() ?? 0;
  const query = useQuery(globalParticipantsQueryOptions(viewerId));

  if (query.isPending) return <PeopleSkeleton />;
  if (query.isError) {
    return (
      <PartError
        isRetrying={query.isFetching}
        onRetry={() => void query.refetch()}
        text={t("error")}
      />
    );
  }
  const online = new Set(query.data.onlineIds);
  const people = Object.values(query.data.people);
  if (people.length === 0) {
    return <PartEmpty description={t("empty_desc")} title={t("empty")} />;
  }
  const groups = [
    { key: "online" as const, list: people.filter(one => online.has(one.id)) },
    { key: "recent" as const, list: people.filter(one => !online.has(one.id)) },
  ].filter(group => group.list.length > 0);

  return (
    <div className="flex flex-col gap-4">
      {groups.map(({ key, list }) => (
        <section className="flex flex-col" key={key}>
          <h3 className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
            {key === "online" ? (
              <span
                aria-hidden="true"
                className="bg-success size-2 rounded-full"
              />
            ) : null}
            {t(key)}
            <span className="tabular-nums">{list.length}</span>
          </h3>
          <ul className="flex flex-col">
            {list.map(person => (
              <li
                className="flex min-h-11 items-center gap-2.5"
                key={person.id}
              >
                <Avatar alt="" size={28} user={person} />
                <UserFormat
                  className="min-w-0 flex-1 truncate text-sm font-medium"
                  link
                  user={person}
                />
                {person.id === viewerId ? null : (
                  <PersonMenu canSilence={canSilence} person={person} />
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
};
