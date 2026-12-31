import type { CSSProperties, RefObject } from "react";

import {
  Popover,
  PopoverContent,
  PopoverTitle,
} from "@vitnode/core/components/ui/popover";
import {
  ContentCommentHideForm,
  preloadContentCommentHideForm,
} from "@vitnode/core/tanstack/comments";
import { cn } from "cn";
import { useState } from "react";
import { useTranslations } from "use-intl";

/**
 * The hide prompt grows out of the menu it replaces: it starts clipped to the
 * menu's size at the trigger's corner (top-right, or bottom-right when it
 * opens upwards) and opens to its own. The menu is end-aligned, so the clip
 * keeps the right edge.
 */
const HIDE_PROMPT_MORPH_CLASS =
  "[clip-path:inset(-2rem_round_var(--radius-xl))] transition-[opacity,scale,translate,clip-path] data-starting-style:translate-none data-starting-style:scale-100 data-starting-style:[clip-path:inset(0_0_calc(100%-var(--menu-height,100%))_calc(100%-var(--menu-width,100%))_round_var(--radius-lg))] data-[side=top]:data-starting-style:[clip-path:inset(calc(100%-var(--menu-height,100%))_0_0_calc(100%-var(--menu-width,100%))_round_var(--radius-lg))]";

interface MenuSize {
  height: number;
  width: number;
}

/** Whether the hide prompt is open, and the size of the menu it grows out of. */
export const useTopicHidePrompt = (
  menuRef: RefObject<HTMLDivElement | null>,
) => {
  const [menuSize, setMenuSize] = useState<MenuSize | null>(null);
  const [open, setOpen] = useState(false);

  return {
    menuSize,
    onOpenChange: setOpen,
    open,
    openFromMenu: () => {
      const rect = menuRef.current?.getBoundingClientRect();
      setMenuSize(rect ? { height: rect.height, width: rect.width } : null);
      // Opens once the form is there (preloaded on hover or focus), so it grows
      // from the menu at its real size, not from a skeleton. A failed load opens
      // it too, to show the error.
      const show = () => {
        setOpen(true);
      };
      void preloadContentCommentHideForm().then(show, show);
    },
  };
};

/** Asks for an optional reason before the topic is hidden. */
export const TopicHidePrompt = ({
  anchor,
  menuSize,
  onHide,
  onOpenChange,
  open,
}: {
  anchor: RefObject<HTMLElement | null>;
  /** The menu it grows out of. */
  menuSize: MenuSize | null;
  /** Rejects when the topic could not be hidden. */
  onHide: (reason: null | string) => Promise<unknown>;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) => {
  const t = useTranslations("@vitnode/forum.topics.detail");

  return (
    <Popover onOpenChange={onOpenChange} open={open}>
      <PopoverContent
        align="end"
        anchor={anchor}
        className={cn(
          "w-80 max-w-[calc(100vw-2rem)] gap-3 p-3",
          HIDE_PROMPT_MORPH_CLASS,
        )}
        style={
          menuSize
            ? ({
                "--menu-height": `${menuSize.height}px`,
                "--menu-width": `${menuSize.width}px`,
              } as CSSProperties)
            : undefined
        }
      >
        <PopoverTitle className="px-1">{t("hide_prompt.title")}</PopoverTitle>
        <ContentCommentHideForm
          description={t("hide_prompt.desc")}
          onCancel={() => {
            onOpenChange(false);
          }}
          onHide={async reason => {
            // A failure keeps the popover open; its toast says why.
            await onHide(reason).then(
              () => {
                onOpenChange(false);
              },
              () => undefined,
            );
          }}
        />
      </PopoverContent>
    </Popover>
  );
};
