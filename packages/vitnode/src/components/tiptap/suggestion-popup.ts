import type { SuggestionProps } from "@tiptap/suggestion";

import React from "react";

export const SUGGESTION_POPUP_WRAPPER_CLASS = "group/suggestion z-50";

export const SUGGESTION_POPUP_CLASS =
  "bg-popover text-popover-foreground ring-border animate-in fade-in-0 motion-safe:zoom-in-98 w-72 max-w-[calc(100vw-1rem)] rounded-lg shadow-md ring-1 duration-150 ease-out origin-top-left rtl:origin-top-right group-data-[side=top]/suggestion:origin-bottom-left rtl:group-data-[side=top]/suggestion:origin-bottom-right";

/** The gap kept between the popup and the edges of the window. */
const WINDOW_EDGE = 8;

export const mountSuggestionPopup = (
  mount: SuggestionProps["mount"],
  element: HTMLElement,
) => {
  element.style.visibility = "hidden";
  element.style.width = "max-content";

  return mount(element, {
    onPosition: ({ placement, strategy, x, y }) => {
      const lastLeft =
        document.documentElement.clientWidth -
        element.offsetWidth -
        WINDOW_EDGE;
      element.dataset.side = placement.split("-")[0];
      Object.assign(element.style, {
        // Tiptap flips the popup but never shifts it back into the window.
        left: `${Math.max(WINDOW_EDGE, Math.min(x, lastLeft))}px`,
        position: strategy,
        top: `${y}px`,
        visibility: "",
      });
    },
  });
};

export const useActiveDescendant = ({
  activeId,
  listId,
  textbox,
}: {
  activeId: string | undefined;
  listId: string;
  textbox: HTMLElement | undefined;
}) => {
  React.useEffect(() => {
    if (!textbox) return;

    textbox.setAttribute("aria-controls", listId);
    if (activeId) {
      textbox.setAttribute("aria-activedescendant", activeId);
    } else {
      textbox.removeAttribute("aria-activedescendant");
    }

    return () => {
      textbox.removeAttribute("aria-activedescendant");
      textbox.removeAttribute("aria-controls");
    };
  }, [activeId, listId, textbox]);
};
