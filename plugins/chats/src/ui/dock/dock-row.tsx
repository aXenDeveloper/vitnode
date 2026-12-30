import { cn } from "cn";
import { AnimatePresence } from "motion/react";
import React from "react";

import type { DockWindow } from "@/client/dock-store";

import type { DockLayoutProps } from "./layout";

import { useReorderMotion } from "../use-reorder-motion";
import { FLOATING_BOTTOM } from "./layout";
import { Rail } from "./rail";
import { useWindowDrag } from "./use-window-drag";
import { useWindowInfo } from "./use-window-info";
import { WindowBody } from "./window-body";
import {
  closeWindow,
  foldWindow,
  wantsFocus,
  WindowFrame,
} from "./window-frame";
import { WindowActions, WindowTitle } from "./window-parts";

const DockCard = ({
  index,
  keys,
  onConversation,
  viewerId,
  window: item,
  ...props
}: {
  index: number;
  keys: readonly string[];
  onConversation: DockLayoutProps["onConversation"];
  ref?: React.Ref<HTMLElement>;
  viewerId: number;
  window: DockWindow;
}) => {
  const info = useWindowInfo(item, viewerId);
  const [autoFocus] = React.useState(() => wantsFocus(item.key));
  const { key } = item;
  const drag = useWindowDrag({ index, isEnabled: keys.length > 1, keys });

  return (
    <WindowFrame
      {...props}
      className="bg-popover ring-border group/window pointer-events-auto flex h-[min(31.25rem,calc(100dvh-6rem))] w-90 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-t-xl shadow-lg ring-1 data-dragging:z-10 data-dragging:shadow-xl"
      data-reorder={key}
      // The row runs left to right to anchor its windows; what is in them does not.
      dir={document.documentElement.dir || undefined}
      info={info}
      window={item}
    >
      <header
        className={cn(
          "bg-muted/60 group-focus-within/window:bg-muted flex shrink-0 items-center gap-1 border-b py-2 ps-3 pe-1.5 transition-colors duration-150",
          keys.length > 1 &&
            "cursor-grab select-none group-data-dragging/window:cursor-grabbing",
        )}
        {...drag}
      >
        <WindowTitle info={info} />
        <WindowActions
          canMoveEnd={index > 0}
          canMoveStart={index < keys.length - 1}
          info={info}
          onClose={() => closeWindow(key)}
          onMinimize={() => foldWindow(key)}
          viewerId={viewerId}
          window={item}
        />
      </header>
      <WindowBody
        autoFocus={autoFocus}
        isGone={info.isGone}
        onClose={() => closeWindow(key)}
        onConversation={id => onConversation(key, id)}
        viewerId={viewerId}
        window={item}
      />
    </WindowFrame>
  );
};

/** Windows side by side along the bottom, and the folded ones as pictures in the corner. */
export const DockRow = ({
  folded,
  isFullScreen,
  onConversation,
  right,
  shown,
  viewerId,
}: DockLayoutProps) => {
  const keys = shown.map(item => item.key);
  const row = useReorderMotion<HTMLDivElement>(keys.join(","));

  return (
    <>
      <div
        className={cn(
          "pointer-events-none fixed z-30 flex transition-[right] duration-200 motion-reduce:transition-none",
          FLOATING_BOTTOM,
        )}
        data-page-chrome="chats-dock-rail"
        style={{ right }}
      >
        <Rail
          isFullScreen={isFullScreen}
          viewerId={viewerId}
          windows={folded}
        />
      </div>
      {isFullScreen ? null : (
        <div
          className="pointer-events-none fixed bottom-0 z-30 flex items-end gap-3 transition-[right] duration-200 motion-reduce:transition-none"
          data-page-chrome="chats-dock"
          dir="ltr"
          ref={row}
          style={{ right: folded.length > 0 ? right + 64 : right }}
        >
          <AnimatePresence anchorX="right" initial={false} mode="popLayout">
            {shown.toReversed().map(item => (
              <DockCard
                index={keys.indexOf(item.key)}
                key={item.key}
                keys={keys}
                onConversation={onConversation}
                viewerId={viewerId}
                window={item}
              />
            ))}
          </AnimatePresence>
        </div>
      )}
    </>
  );
};
