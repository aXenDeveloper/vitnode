import {
  ArrowBendUpLeftIcon,
  DotsThreeVerticalIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { ChatMessage } from "@/contract/messages";

import { FocusedRowContext } from "../thread/focused-row";
import { useThread } from "../thread/thread-context";

/**
 * Reply and the full menu beside a bubble. With a mouse they appear on hover or
 * keyboard focus; on touch the menu button is always there.
 */
export const MessageToolbar = ({
  message,
  name,
}: {
  message: ChatMessage;
  name: string;
}) => {
  const t = useTranslations("@vitnode/chats.thread.actions");
  const { capabilities, commands } = useThread();
  const tabIndex = React.useContext(FocusedRowContext) ? 0 : -1;

  return (
    <div
      className={cn(
        "flex shrink-0 items-center",
        "motion-reduce:transition-none pointer-fine:opacity-0 pointer-fine:transition-opacity pointer-fine:duration-150 pointer-fine:group-focus-within/message:opacity-100 pointer-fine:group-hover/message:opacity-100 pointer-fine:has-aria-expanded:opacity-100",
        "group-data-[align=end]/message:flex-row-reverse",
      )}
    >
      {capabilities.canWrite && !message.isDeleted && (
        <TooltipWithContent text={t("reply")}>
          <Button
            aria-label={t("reply_to", { name })}
            className="text-muted-foreground pointer-coarse:hidden"
            onClick={() => {
              commands.reply(message);
            }}
            size="icon-xs"
            tabIndex={tabIndex}
            variant="ghost"
          >
            <ArrowBendUpLeftIcon aria-hidden className="rtl:-scale-x-100" />
          </Button>
        </TooltipWithContent>
      )}
      <TooltipWithContent text={t("more")}>
        <Button
          aria-haspopup="menu"
          aria-label={t("more_for", { name })}
          className="text-muted-foreground"
          onClick={event => {
            commands.openMenu(message, event.currentTarget);
          }}
          size="icon-xs"
          tabIndex={tabIndex}
          variant="ghost"
        >
          <DotsThreeVerticalIcon aria-hidden weight="bold" />
        </Button>
      </TooltipWithContent>
    </div>
  );
};
