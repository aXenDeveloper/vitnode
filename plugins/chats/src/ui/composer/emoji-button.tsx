import { SmileyIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerTitle,
} from "@vitnode/core/components/ui/drawer";
import { Popover, PopoverContent } from "@vitnode/core/components/ui/popover";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import { useCoarsePointer } from "@vitnode/core/hooks/use-coarse-pointer";
import React from "react";
import { useTranslations } from "use-intl";

import { LazyEmojiPicker } from "./lazy-emoji-picker";

/** Opens the emoji grid: beside the button with a mouse, from the bottom on touch. */
export const EmojiButton = ({
  onSelect,
}: {
  onSelect: (emoji: string) => void;
}) => {
  const t = useTranslations("@vitnode/chats.composer.emoji");
  const isCoarse = useCoarsePointer();
  const [isOpen, setIsOpen] = React.useState(false);
  const [hasPicked, setHasPicked] = React.useState(false);
  const buttonRef = React.useRef<HTMLButtonElement>(null);

  const change = (open: boolean) => {
    if (open) setHasPicked(false);
    setIsOpen(open);
  };
  const pick = (emoji: string) => {
    setHasPicked(true);
    setIsOpen(false);
    onSelect(emoji);
  };
  // After a pick the focus goes to the text, which `onSelect` sees to.
  const finalFocus = hasPicked ? false : buttonRef;

  return (
    <>
      <TooltipWithContent text={t("open")}>
        <Button
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          aria-label={t("open")}
          onClick={() => {
            change(!isOpen);
          }}
          ref={buttonRef}
          size="icon-sm"
          variant="ghost"
        >
          <SmileyIcon aria-hidden className="size-4.5" weight="duotone" />
        </Button>
      </TooltipWithContent>
      {isCoarse ? (
        <Drawer onOpenChange={change} open={isOpen}>
          <DrawerContent finalFocus={finalFocus}>
            <DrawerTitle className="sr-only">{t("title")}</DrawerTitle>
            <LazyEmojiPicker onSelect={pick} />
          </DrawerContent>
        </Drawer>
      ) : (
        <Popover onOpenChange={change} open={isOpen}>
          <PopoverContent
            align="start"
            anchor={buttonRef}
            aria-label={t("title")}
            className="w-80 p-0"
            finalFocus={finalFocus}
            side="top"
          >
            <LazyEmojiPicker autoFocus onSelect={pick} />
          </PopoverContent>
        </Popover>
      )}
    </>
  );
};
