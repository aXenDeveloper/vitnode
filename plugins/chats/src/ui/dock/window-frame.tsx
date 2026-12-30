import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useTranslations } from "use-intl";

import type { DockWindow } from "@/client/dock-store";

import {
  activate,
  close,
  dockState,
  minimize,
  useDock,
} from "@/client/dock-store";
import { registerSurface } from "@/client/focus";
import { dismissMessageToast } from "@/ui/toast/message-toasts";

import type { WindowInfo } from "./use-window-info";

const RAIL_KEY = "data-chats-folded";

/** Marks the control a folded window goes back to, so the focus can follow it there. */
export const foldedProps = (key: string) => ({ [RAIL_KEY]: key });

export const focusFolded = (key: string): void => {
  requestAnimationFrame(() => {
    const target =
      document.querySelector<HTMLElement>(`[${RAIL_KEY}="${key}"]`) ??
      document.querySelector<HTMLElement>("[data-chats-window]");
    target?.focus({ preventScroll: true });
  });
};

const isInside = (key: string): boolean =>
  document.activeElement?.closest(`[data-chats-window="${key}"]`) != null;

/** Folds a window away. The focus goes to the control that brings it back. */
export const foldWindow = (key: string): void => {
  const wasInside = isInside(key);
  minimize(key);
  if (wasInside) focusFolded(key);
};

export const closeWindow = (key: string): void => {
  const wasInside = isInside(key);
  close(key);
  if (wasInside) focusFolded(key);
};

const COMPOSER = '[contenteditable="true"], textarea:not([readonly])';

/**
 * A window's element: it announces the conversation as on screen, takes the
 * focus when the member asked for it, and Escape folds it away. It never traps
 * the focus, so the page stays usable beside it.
 */
export const WindowFrame = ({
  children,
  className,
  info,
  onFold = foldWindow,
  window: item,
  ...props
}: {
  children: React.ReactNode;
  className?: string;
  info: WindowInfo;
  /** What Escape does. Folds the window away by default. */
  onFold?: (key: string) => void;
  window: DockWindow;
} & Omit<React.ComponentProps<typeof m.section>, "children" | "ref">) => {
  const t = useTranslations("@vitnode/chats.dock");
  const element = React.useRef<HTMLElement>(null);
  const isStill = useReducedMotion();
  const { activeKey, focusRequest } = useDock();
  const { conversationId, key } = item;
  const kind = info.conversation?.kind;

  React.useEffect(() => {
    if (!element.current || conversationId === null || !kind) return;
    dismissMessageToast(conversationId);

    return registerSurface({ conversationId, element: element.current, kind });
  }, [conversationId, kind]);

  // Asking again for a window that is already there puts the focus back in it.
  const answered = React.useRef(focusRequest);
  React.useEffect(() => {
    if (focusRequest === answered.current) return;
    answered.current = focusRequest;
    if (activeKey !== key) return;
    const target = element.current?.querySelector<HTMLElement>(COMPOSER);
    (target ?? element.current)?.focus({ preventScroll: true });
  }, [activeKey, focusRequest, key]);

  return (
    <m.section
      animate={{ opacity: 1, y: 0 }}
      aria-label={t("window", { name: info.name })}
      className={cn("outline-none", className)}
      data-chats-window={key}
      exit={{
        opacity: 0,
        transition: { duration: isStill ? 0 : 0.12, ease: [0.4, 0, 1, 1] },
        y: isStill ? 0 : 12,
      }}
      initial={isStill ? false : { opacity: 0, y: 20 }}
      onFocusCapture={() => activate(key)}
      onKeyDown={event => {
        // Menus and pickers of the thread live outside the element, and what
        // the composer does with Escape comes first.
        if (
          event.key !== "Escape" ||
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          !event.currentTarget.contains(event.target as Node)
        ) {
          return;
        }
        event.preventDefault();
        onFold(key);
      }}
      onPointerDownCapture={() => activate(key)}
      ref={element}
      tabIndex={-1}
      transition={{ duration: isStill ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}
      {...props}
    >
      {children}
    </m.section>
  );
};

/** Whether a window that mounts now was opened to be typed in. Restored ones were not. */
export const wantsFocus = (key: string): boolean => {
  const { activeKey, focusRequest } = dockState();

  return focusRequest > 0 && activeKey === key;
};
