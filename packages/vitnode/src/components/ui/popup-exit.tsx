import React from "react";

const MOVING = ["opacity", "scale", "translate"] as const;

type Look = Record<(typeof MOVING)[number], string>;

interface PopupCopy {
  /** How far each of its parts had opened or closed. */
  looks: Look[];
  root: HTMLElement;
  /** Where each scrolled element inside it was. */
  scrolled: [element: Element, top: number][];
}

/** The backdrop, if it has one, and the popup itself, inside its positioner. */
const partsOf = (portal: HTMLElement): HTMLElement[] =>
  ["overlay", "content"].flatMap(
    part => portal.querySelector<HTMLElement>(`[data-slot$="-${part}"]`) ?? [],
  );

/** The portal as it looks now; a plain clone forgets typed text and scrolling. */
const copyOf = (portal: HTMLElement): PopupCopy => {
  const root = portal.cloneNode(true) as HTMLElement;
  const copied = root.querySelectorAll("*");
  const scrolled: PopupCopy["scrolled"] = [];
  for (const [index, element] of portal.querySelectorAll("*").entries()) {
    const twin = copied[index];
    if (
      (element instanceof HTMLInputElement &&
        twin instanceof HTMLInputElement &&
        element.type !== "file") ||
      (element instanceof HTMLTextAreaElement &&
        twin instanceof HTMLTextAreaElement)
    ) {
      twin.value = element.value;
    }
    if (element.scrollTop > 0) scrolled.push([twin, element.scrollTop]);
  }
  root.inert = true;
  root.ariaHidden = "true";
  const looks = partsOf(portal).map(part => {
    const { opacity, scale, translate } = getComputedStyle(part);

    return { opacity, scale, translate };
  });

  return { looks, root, scrolled };
};

/** Shows the copy, runs the closing transitions its classes define, drops it. */
const playExit = ({ looks, root, scrolled }: PopupCopy) => {
  const parts = partsOf(root);
  // Without a transition the entrance styles of a new element don't play.
  for (const [index, part] of parts.entries()) {
    part.style.transition = "none";
    Object.assign(part.style, looks[index]);
  }
  document.body.append(root);
  for (const [element, top] of scrolled) element.scrollTop = top;
  for (const part of parts) {
    // Applies the styles so far, for the exit to start from.
    part.getBoundingClientRect();
    part.style.transition = "";
    for (const property of MOVING) part.style[property] = "";
    part.removeAttribute("data-open");
    part.setAttribute("data-closed", "");
    part.setAttribute("data-ending-style", "");
  }
  const exits = parts.flatMap(part => part.getAnimations());
  void Promise.allSettled(exits.map(async exit => await exit.finished)).then(
    () => {
      root.remove();
    },
  );
};

/**
 * Lets an open popup close with its animation when what renders it goes away,
 * such as the table row its menu was in. React removes the popup at once then,
 * so an inert copy plays the exit, or the rest of one that had started.
 *
 * Put it first in the popup's portal. The popup's `data-slot` has to end in
 * `-content` and its backdrop's in `-overlay`.
 */
export const PopupExit = () => {
  const marker = React.useRef<HTMLSpanElement>(null);

  React.useLayoutEffect(() => {
    const node = marker.current;
    const portal = node?.parentElement;
    if (!portal) return;

    return () => {
      const popup = partsOf(portal).at(-1);
      if (typeof popup?.getAnimations !== "function") return;
      // One that has finished closing is removed here too.
      const isClosing = popup.matches("[data-ending-style]");
      if (isClosing && popup.getAnimations().length === 0) return;
      if (!isClosing && !popup.matches("[data-open]")) return;
      const copy = copyOf(portal);
      // Strict Mode and Suspense also clean up, and leave the popup in place.
      queueMicrotask(() => {
        if (!node.isConnected) playExit(copy);
      });
    };
  }, []);

  return <span hidden ref={marker} />;
};
