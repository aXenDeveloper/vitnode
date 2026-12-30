import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import {
  ArrowBendUpLeftIcon,
  ArrowBendUpRightIcon,
  CheckCircleIcon,
  CopyIcon,
  FlagIcon,
  PencilSimpleIcon,
  PushPinIcon,
  PushPinSlashIcon,
  TranslateIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerTitle,
} from "@vitnode/core/components/ui/drawer";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@vitnode/core/components/ui/dropdown-menu";
import { Popover, PopoverContent } from "@vitnode/core/components/ui/popover";
import { useCoarsePointer } from "@vitnode/core/hooks/use-coarse-pointer";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { ChatMessage } from "@/contract/messages";

import { LazyEmojiPicker } from "../composer/lazy-emoji-picker";
import { QuickReactions } from "./quick-reactions";

export type MessageAction =
  | "copy"
  | "delete"
  | "edit"
  | "forward"
  | "pin"
  | "reply"
  | "report"
  | "select"
  | "translate"
  | "unpin";

const ACTIONS: readonly {
  icon: PhosphorIcon;
  id: MessageAction;
  isDuotone?: boolean;
  isFlipped?: boolean;
}[] = [
  { icon: ArrowBendUpLeftIcon, id: "reply", isFlipped: true },
  { icon: CopyIcon, id: "copy", isDuotone: true },
  { icon: PencilSimpleIcon, id: "edit", isDuotone: true },
  { icon: PushPinIcon, id: "pin", isDuotone: true },
  { icon: PushPinSlashIcon, id: "unpin", isDuotone: true },
  { icon: ArrowBendUpRightIcon, id: "forward", isFlipped: true },
  { icon: TranslateIcon, id: "translate" },
  { icon: CheckCircleIcon, id: "select", isDuotone: true },
  { icon: FlagIcon, id: "report", isDuotone: true },
  { icon: TrashIcon, id: "delete", isDuotone: true },
];

export interface MessageMenuTarget {
  actions: ReadonlySet<MessageAction>;
  anchor: HTMLElement;
  canReact: boolean;
  message: ChatMessage;
}

/**
 * What can be done with one message: a menu at its button with a mouse, a
 * bottom drawer on touch. One instance serves the whole thread, so rows stay
 * light. `target` outlives `isOpen` for the closing animation.
 */
const MessageMenu = ({
  isOpen,
  onAction,
  onOpenChange,
  onReact,
  target,
}: {
  isOpen: boolean;
  onAction: (action: MessageAction, message: ChatMessage) => void;
  onOpenChange: (isOpen: boolean) => void;
  onReact: (message: ChatMessage, emoji: string) => void;
  target: MessageMenuTarget;
}) => {
  const t = useTranslations("@vitnode/chats.thread.actions");
  const isCoarse = useCoarsePointer();
  const [isPicking, setIsPicking] = React.useState(false);
  const { actions, anchor, canReact, message } = target;
  const items = ACTIONS.filter(({ id }) => actions.has(id));

  const react = (emoji: string) => {
    setIsPicking(false);
    onOpenChange(false);
    onReact(message, emoji);
  };
  // The row may have scrolled out of the list by the time this closes.
  const finalFocus = () => (anchor.isConnected ? anchor : false);

  const quick = canReact && (
    <QuickReactions
      message={message}
      onMore={() => {
        setIsPicking(true);
        if (!isCoarse) onOpenChange(false);
      }}
      onReact={react}
    />
  );

  if (isCoarse) {
    return (
      <Drawer
        onOpenChange={open => {
          if (!open) setIsPicking(false);
          onOpenChange(open);
        }}
        open={isOpen}
      >
        <DrawerContent finalFocus={finalFocus}>
          <DrawerTitle className="sr-only">{t("title")}</DrawerTitle>
          {isPicking ? (
            <LazyEmojiPicker onSelect={react} />
          ) : (
            <div className="flex min-h-0 flex-col overflow-y-auto overscroll-contain pb-[max(0.5rem,env(safe-area-inset-bottom))]">
              {quick}
              {items.map(({ icon: Icon, id, isDuotone, isFlipped }) => (
                <Button
                  className={cn(
                    "h-12 justify-start rounded-none px-5 text-base",
                    id === "delete" ? "text-destructive" : "text-foreground",
                  )}
                  key={id}
                  onClick={() => {
                    onOpenChange(false);
                    onAction(id, message);
                  }}
                  variant="ghost"
                >
                  <Icon
                    aria-hidden
                    className={cn("size-5", isFlipped && "rtl:-scale-x-100")}
                    weight={isDuotone ? "duotone" : "regular"}
                  />
                  {t(id)}
                </Button>
              ))}
            </div>
          )}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <>
      <DropdownMenu onOpenChange={onOpenChange} open={isOpen}>
        <DropdownMenuContent
          align="end"
          anchor={anchor}
          aria-label={t("title")}
          className="w-60"
          // The emoji picker takes the focus over when it opens from here.
          finalFocus={isPicking ? false : finalFocus}
        >
          {quick}
          {quick && <DropdownMenuSeparator />}
          {items.map(({ icon: Icon, id, isDuotone, isFlipped }) => (
            <React.Fragment key={id}>
              {id === "delete" && <DropdownMenuSeparator />}
              <DropdownMenuItem
                onClick={() => {
                  onAction(id, message);
                }}
                variant={id === "delete" ? "destructive" : "default"}
              >
                <Icon
                  aria-hidden
                  className={isFlipped ? "rtl:-scale-x-100" : undefined}
                  weight={isDuotone ? "duotone" : "regular"}
                />
                {t(id)}
              </DropdownMenuItem>
            </React.Fragment>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Popover
        onOpenChange={open => {
          if (!open) setIsPicking(false);
        }}
        open={isPicking}
      >
        <PopoverContent
          align="end"
          anchor={anchor}
          aria-label={t("react_more")}
          className="w-80 p-0"
          finalFocus={finalFocus}
        >
          <LazyEmojiPicker autoFocus onSelect={react} />
        </PopoverContent>
      </Popover>
    </>
  );
};

export default MessageMenu;
