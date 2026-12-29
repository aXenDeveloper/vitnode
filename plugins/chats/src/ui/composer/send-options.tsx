import type { RichTextDocument } from "@vitnode/api/content/rich-text/document";

import {
  CaretUpIcon,
  ClockIcon,
  ListChecksIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vitnode/core/components/ui/dropdown-menu";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import React from "react";
import { useTranslations } from "use-intl";

import type { Conversation } from "@/contract/conversations";

import { scheduledQueryOptions } from "@/client/queries";

const ScheduleDialog = React.lazy(
  async () => await import("./schedule-dialog"),
);
const ScheduledList = React.lazy(async () => await import("./scheduled-list"));

export interface ScheduleContent {
  body: RichTextDocument;
  fileIds: number[];
  replyToId: null | number;
}

/** Other ways to send: at a set time, and what already waits for its time. */
export const SendOptions = ({
  canSchedule,
  conversation,
  getMessage,
  hasContext,
  onScheduled,
  viewerId,
}: {
  /** Whether there is a complete message to schedule. */
  canSchedule: boolean;
  conversation: Conversation;
  getMessage: () => ScheduleContent;
  /** A page is attached. Scheduled messages cannot carry one. */
  hasContext: boolean;
  onScheduled: () => void;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.composer.schedule");
  const [open, setOpen] = React.useState<"list" | "new" | null>(null);
  const [message, setMessage] = React.useState<null | ScheduleContent>(null);
  const [openCount, setOpenCount] = React.useState(0);
  const [wasListOpened, setWasListOpened] = React.useState(false);
  const { data } = useQuery(scheduledQueryOptions(viewerId, conversation.id));
  const waiting =
    data?.scheduled.filter(
      item => item.status === "pending" || item.status === "failed",
    ).length ?? 0;

  return (
    <>
      <DropdownMenu>
        <TooltipWithContent text={t("menu")}>
          <DropdownMenuTrigger
            render={
              <Button
                aria-label={t("menu")}
                className="relative w-6"
                size="icon-sm"
                variant="ghost"
              />
            }
          >
            <CaretUpIcon aria-hidden />
            {waiting > 0 && (
              <span
                aria-hidden
                className="bg-primary absolute end-0.5 top-0.5 size-1.5 rounded-full"
              />
            )}
          </DropdownMenuTrigger>
        </TooltipWithContent>
        <DropdownMenuContent align="end" className="w-60" side="top">
          <DropdownMenuItem
            disabled={!canSchedule || hasContext}
            onClick={() => {
              setMessage(getMessage());
              setOpenCount(count => count + 1);
              setOpen("new");
            }}
          >
            <ClockIcon aria-hidden weight="duotone" />
            <span className="min-w-0">
              {t("open")}
              {hasContext && (
                <span className="block text-xs">{t("no_page")}</span>
              )}
            </span>
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              setWasListOpened(true);
              setOpen("list");
            }}
          >
            <ListChecksIcon aria-hidden weight="duotone" />
            {waiting > 0 ? t("list", { count: waiting }) : t("list_title")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <React.Suspense fallback={null}>
        {message && (
          <ScheduleDialog
            conversation={conversation}
            isOpen={open === "new"}
            key={openCount}
            message={message}
            onDone={onScheduled}
            onOpenChange={isOpen => {
              setOpen(isOpen ? "new" : null);
            }}
            viewerId={viewerId}
          />
        )}
        {wasListOpened && (
          <ScheduledList
            conversation={conversation}
            isOpen={open === "list"}
            onOpenChange={isOpen => {
              setOpen(isOpen ? "list" : null);
            }}
            viewerId={viewerId}
          />
        )}
      </React.Suspense>
    </>
  );
};
