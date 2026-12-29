import type {
  SuggestionKeyDownProps,
  SuggestionProps,
} from "@tiptap/suggestion";

import React from "react";

export const SUGGESTION_POPUP_WRAPPER_CLASS = "group/suggestion z-50";

export const SUGGESTION_POPUP_CLASS =
  "bg-popover text-popover-foreground ring-border animate-in fade-in-0 motion-safe:zoom-in-98 w-72 max-w-[calc(100vw-1rem)] rounded-lg shadow-md ring-1 duration-150 ease-out origin-top-left rtl:origin-top-right group-data-[side=top]/suggestion:origin-bottom-left rtl:group-data-[side=top]/suggestion:origin-bottom-right";

/** The gap kept between the popup and the edges of the window. */
const WINDOW_EDGE = 8;

/**
 * A pointer selection dismisses the live list immediately. Fade only its
 * inert copy so the editor can accept new input during the exit.
 */
export const fadePickedSuggestion = (
  event: React.MouseEvent<HTMLButtonElement>,
) => {
  if (
    event.detail === 0 ||
    typeof Element.prototype.animate !== "function" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;

  const list = event.currentTarget.closest<HTMLElement>('[role="listbox"]');
  const wrapper = list?.parentElement;
  if (!list || !wrapper) return;

  const copy = wrapper.cloneNode(true) as HTMLElement;
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  copy.style.pointerEvents = "none";
  for (const child of copy.querySelectorAll("[id]"))
    child.removeAttribute("id");
  const content = copy.firstElementChild;
  if (!(content instanceof HTMLElement)) return;
  content.style.animation = "none";
  wrapper.after(copy);
  content.scrollTop = list.scrollTop;

  const remove = () => copy.remove();
  void copy
    .animate({ opacity: [1, 0] }, { duration: 100, easing: "ease-out" })
    .finished.then(remove, remove);
};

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

export interface SuggestionListRef {
  onKeyDown: (props: SuggestionKeyDownProps) => boolean;
}

/** The active option, its keyboard control and its ids, shared by the suggestion lists. */
export const useSuggestionList = <TItem>({
  items,
  onSelect,
  ref,
  textbox,
}: {
  items: TItem[];
  onSelect: (item: TItem) => void;
  ref: React.Ref<SuggestionListRef> | undefined;
  textbox: HTMLElement | undefined;
}) => {
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [renderedItems, setRenderedItems] = React.useState(items);
  const listRef = React.useRef<HTMLDivElement>(null);
  const baseId = React.useId();
  const listId = `${baseId}-list`;
  const optionIdOf = (index: number) => `${baseId}-option-${index}`;

  if (renderedItems !== items) {
    setRenderedItems(items);
    setActiveIndex(0);
  }

  React.useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }) => {
      if (items.length === 0) return false;

      if (event.key === "ArrowUp") {
        setActiveIndex(current => (current + items.length - 1) % items.length);

        return true;
      }

      if (event.key === "ArrowDown") {
        setActiveIndex(current => (current + 1) % items.length);

        return true;
      }

      if (event.key === "Enter" || event.key === "Tab") {
        const item = items[activeIndex];
        if (item) onSelect(item);

        return true;
      }

      return false;
    },
  }));

  useActiveDescendant({
    activeId: items[activeIndex] ? optionIdOf(activeIndex) : undefined,
    listId,
    textbox,
  });

  React.useEffect(() => {
    listRef.current
      ?.querySelector("[data-active='true']")
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  return { activeIndex, listId, listRef, optionIdOf, setActiveIndex };
};
