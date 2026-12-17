import { useRouter } from "@tanstack/react-router";

export const INTERACTIVE =
  'a,button,input,textarea,select,form,iframe,label,video,[role="button"],[role="checkbox"],[role="dialog"]';

/**
 * Click handlers that make a whole card open `href`, like a social feed. A
 * click on the card's own links, buttons or media keeps its own meaning; a
 * click that ends a text selection does nothing, so text stays selectable;
 * Cmd/Ctrl or the middle button opens a new tab. The card's title link stays
 * the keyboard and screen-reader way in.
 */
export const useCardOpen = (href: string) => {
  const router = useRouter();

  const open = (event: React.MouseEvent<HTMLElement>) => {
    const element = event.target as HTMLElement;
    // Portaled UI (a lightbox, the reaction picker) bubbles through React,
    // not through the card's DOM.
    if (!event.currentTarget.contains(element)) return;
    if (element.closest(INTERACTIVE)) return;
    if (window.getSelection()?.toString()) return;
    if (event.metaKey || event.ctrlKey || event.button === 1) {
      window.open(href, "_blank", "noopener");

      return;
    }
    void router.navigate({ href });
  };

  return { onAuxClick: open, onClick: open };
};
