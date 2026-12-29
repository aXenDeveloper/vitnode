/** How a navigation moves: a slide, one tab to the next, or a fade in place. */
export type PageTransitionKind = "fade" | "slide" | "tab";

export type PageTransitionDirection = "back" | "forward";

export interface PageTransition {
  direction: PageTransitionDirection;
  kind: PageTransitionKind;
}

/**
 * What a link says about its own navigation, as `data-page-transition` on the
 * link or anything around it: `back` for a link up the hierarchy, `forward`
 * for the next page, `fade` for a menu of unrelated sections, `none` to swap
 * the page instantly.
 */
export type PageTransitionHint = "fade" | "none" | PageTransitionDirection;

export interface PageTransitionInput {
  fromPath: string;
  hint?: PageTransitionHint;
  /** `to` minus `from` in the browser history; `0` for a replaced entry. */
  historyDelta: number;
  /** How this history entry was first reached, for Back and Forward. */
  previous?: PageTransition;
  /** The clicked tab and the tab it leaves, when the link is a tab. */
  tabs?: { from: number; to: number };
  toPath: string;
}

const segmentsOf = (path: string): string[] => path.split("/").filter(Boolean);

const isAncestorPath = (ancestor: string, path: string): boolean => {
  const parent = segmentsOf(ancestor);
  const child = segmentsOf(path);

  return (
    parent.length < child.length &&
    parent.every((segment, index) => segment === child[index])
  );
};

const reverse = (direction: PageTransitionDirection): PageTransitionDirection =>
  direction === "back" ? "forward" : "back";

/** The kind and direction of a navigation, or `null` to swap without motion. */
export const resolvePageTransition = ({
  fromPath,
  hint,
  historyDelta,
  previous,
  tabs,
  toPath,
}: PageTransitionInput): null | PageTransition => {
  if (historyDelta < 0) {
    if (previous?.kind === "tab") {
      return { direction: reverse(previous.direction), kind: "tab" };
    }

    return { direction: "back", kind: previous?.kind ?? "slide" };
  }
  // Browser Forward: the entry was opened before, so it moves the same way.
  if (previous) return previous;
  if (hint === "none") return null;
  if (tabs) {
    return { direction: tabs.to < tabs.from ? "back" : "forward", kind: "tab" };
  }
  if (hint === "fade") return { direction: "forward", kind: "fade" };
  const direction =
    hint ?? (isAncestorPath(toPath, fromPath) ? "back" : "forward");

  // A redirect or a replaced entry doesn't lead deeper: it changes in place.
  return {
    direction,
    kind: historyDelta === 0 && direction === "forward" ? "fade" : "slide",
  };
};
