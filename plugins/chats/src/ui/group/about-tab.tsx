import {
  ClockCounterClockwiseIcon,
  PencilSimpleIcon,
  UserCircleIcon,
} from "@phosphor-icons/react/ssr";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@vitnode/core/components/ui/dialog";
import { userProfileHref } from "@vitnode/core/components/user-profile-href";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { FormFieldsPendingSkeleton } from "@vitnode/core/tanstack/pending";
import React from "react";
import { useTranslations } from "use-intl";

import type { Conversation } from "@/contract/conversations";

import { NotificationOptions } from "@/ui/settings/mute-menu";

import { LeaveActions } from "./leave-actions";

const EditGroupForm = React.lazy(async () => await import("./edit-group-form"));

const EditGroup = ({ conversation }: { conversation: Conversation }) => {
  const t = useTranslations("@vitnode/chats.group.edit");
  const [isOpen, setIsOpen] = React.useState(false);

  return (
    <>
      <Button
        className="self-start"
        onClick={() => {
          setIsOpen(true);
        }}
        size="sm"
        variant="outline"
      >
        <PencilSimpleIcon aria-hidden="true" weight="duotone" />
        {t("open")}
      </Button>
      <Dialog onOpenChange={setIsOpen} open={isOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("desc")}</DialogDescription>
          </DialogHeader>
          <React.Suspense fallback={<FormFieldsPendingSkeleton rows={3} />}>
            <EditGroupForm
              conversation={conversation}
              // A conflict brings a newer version; the form starts again from it.
              key={conversation.version}
              onSaved={() => {
                setIsOpen(false);
              }}
            />
          </React.Suspense>
        </DialogContent>
      </Dialog>
    </>
  );
};

/** What a conversation is, how it notifies the viewer, and the way out of it. */
export const AboutTab = ({
  conversation,
  onGone,
}: {
  conversation: Conversation;
  onGone: () => void;
}) => {
  const t = useTranslations("@vitnode/chats.group");
  const peer =
    conversation.kind === "direct" && conversation.peerId !== null
      ? conversation.people[conversation.peerId]
      : undefined;

  return (
    <div className="flex flex-col gap-6">
      {conversation.description ? (
        <p className="text-sm leading-relaxed text-pretty wrap-anywhere whitespace-pre-line">
          {conversation.description}
        </p>
      ) : null}
      {conversation.kind === "group" ? (
        <p className="text-muted-foreground flex items-start gap-2 text-sm leading-relaxed text-pretty">
          <ClockCounterClockwiseIcon
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0"
            weight="duotone"
          />
          {t(conversation.shareHistory ? "history.on" : "history.off")}
        </p>
      ) : null}
      {peer ? (
        <HrefLink
          className={buttonVariants({
            className: "self-start",
            size: "sm",
            variant: "outline",
          })}
          href={userProfileHref(peer.nameCode)}
        >
          <UserCircleIcon aria-hidden="true" weight="duotone" />
          {t("details.view_profile")}
        </HrefLink>
      ) : null}
      {conversation.kind === "group" &&
      conversation.capabilities.canManageGroup ? (
        <EditGroup conversation={conversation} />
      ) : null}
      <section className="flex flex-col gap-2 border-t pt-5">
        <h3 className="text-sm font-semibold">{t("details.notifications")}</h3>
        <NotificationOptions conversation={conversation} />
      </section>
      {conversation.kind === "global" ? null : (
        <section className="border-t pt-5">
          <LeaveActions conversation={conversation} onGone={onGone} />
        </section>
      )}
    </div>
  );
};
