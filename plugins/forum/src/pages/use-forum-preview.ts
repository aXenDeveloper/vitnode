import React from "react";

import type { ForumTreeNode } from "./forum-cover";

import { forumColor } from "./forum-cover";

/** The first hover waits this long before the card opens. */
const OPEN_DELAY = 250;
/** After the card closes, the next hover within this window opens it at once. */
const SKIP_DELAY = 300;
/** Leaving the tree closes the card this much later; coming back keeps it. */
const CLOSE_DELAY = 150;
/** A row crossed on the way to the card takes over only if the pointer rests. */
const AIM_DELAY = 150;

interface Point {
  x: number;
  y: number;
}

export interface RowHighlight {
  color: string;
  height: number;
  id: number;
  /** Keyboard focus and the first hover jump instead of gliding. */
  instant: boolean;
  visible: boolean;
  width: number;
  x: number;
  y: number;
}

export interface PreviewPosition {
  /** The first open and keyboard focus place the card without gliding. */
  instant: boolean;
  node: ForumTreeNode;
  y: number;
}

const cross = (a: Point, b: Point, c: Point) =>
  (a.x - c.x) * (b.y - c.y) - (b.x - c.x) * (a.y - c.y);

const inTriangle = (p: Point, a: Point, b: Point, c: Point) => {
  const d1 = cross(p, a, b);
  const d2 = cross(p, b, c);
  const d3 = cross(p, c, a);

  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
};

/**
 * What the tree's pointer and keyboard do: which row the highlight is on, and
 * when the card beside it opens, moves and closes. Spread `navProps` on the
 * tree's `nav` and call `show` from its rows.
 */
export const useForumPreview = () => {
  const navRef = React.useRef<HTMLElement>(null);
  const cardRef = React.useRef<HTMLDivElement>(null);
  const [highlight, setHighlight] = React.useState<RowHighlight | null>(null);
  const [card, setCard] = React.useState<PreviewPosition | null>(null);
  const [open, setOpen] = React.useState(false);
  const openRef = React.useRef(false);
  const openTimer = React.useRef<number>(undefined);
  const closeTimer = React.useRef<number>(undefined);
  const closedAt = React.useRef(0);
  // Safe triangle: where the pointer last was on the active row, where it is
  // now, and the row it crossed while heading for the card.
  const activeRow = React.useRef<HTMLElement | null>(null);
  const anchor = React.useRef<null | Point>(null);
  const pointer = React.useRef<Point>({ x: 0, y: 0 });
  const pending = React.useRef<null | {
    element: HTMLElement;
    node: ForumTreeNode;
  }>(null);
  const pendingTimer = React.useRef<number>(undefined);

  const setCardOpen = (next: boolean) => {
    openRef.current = next;
    setOpen(next);
  };

  const closeCard = () => {
    window.clearTimeout(openTimer.current);
    if (openRef.current) closedAt.current = performance.now();
    setCardOpen(false);
  };

  const cancelPending = () => {
    window.clearTimeout(pendingTimer.current);
    pending.current = null;
  };

  /** Is the pointer on its way from the active row to the open card? */
  const aimingAtCard = () => {
    const box = cardRef.current?.getBoundingClientRect();
    if (!openRef.current || !anchor.current || !box) return false;

    return inTriangle(
      pointer.current,
      anchor.current,
      { x: box.right, y: box.top - 8 },
      { x: box.right, y: box.bottom + 8 },
    );
  };

  const apply = (
    element: HTMLElement,
    node: ForumTreeNode,
    keyboard: boolean,
  ) => {
    const nav = navRef.current;
    if (!nav) return;
    cancelPending();
    activeRow.current = element;
    anchor.current = keyboard ? null : pointer.current;
    const box = nav.getBoundingClientRect();
    const row = element.getBoundingClientRect();
    const y = row.top - box.top;
    setHighlight(previous => ({
      color: forumColor(node),
      height: row.height,
      id: node.id,
      instant: keyboard || !previous?.visible,
      visible: true,
      width: row.width,
      x: row.left - box.left,
      y,
    }));

    window.clearTimeout(openTimer.current);
    const wasOpen = openRef.current;
    const warm = performance.now() - closedAt.current < SKIP_DELAY;
    if (wasOpen || keyboard || warm) {
      setCard({ instant: keyboard || !wasOpen, node, y });
      setCardOpen(true);

      return;
    }
    openTimer.current = window.setTimeout(() => {
      setCard({ instant: true, node, y });
      setCardOpen(true);
    }, OPEN_DELAY);
  };

  const show = (
    element: HTMLElement,
    node: ForumTreeNode,
    keyboard: boolean,
  ) => {
    if (!window.matchMedia("(width >= 64rem)").matches) return;
    if (!keyboard && aimingAtCard()) {
      pending.current = { element, node };
      window.clearTimeout(pendingTimer.current);
      pendingTimer.current = window.setTimeout(() => {
        const next = pending.current;
        if (next) apply(next.element, next.node, false);
      }, AIM_DELAY);

      return;
    }
    apply(element, node, keyboard);
  };

  const hide = () => {
    cancelPending();
    activeRow.current = null;
    anchor.current = null;
    setHighlight(previous => previous && { ...previous, visible: false });
    closeCard();
  };

  React.useEffect(
    () => () => {
      window.clearTimeout(openTimer.current);
      window.clearTimeout(closeTimer.current);
      window.clearTimeout(pendingTimer.current);
    },
    [],
  );

  // Escape closes the card for mouse users too, whose focus is not in the tree.
  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      window.clearTimeout(openTimer.current);
      closedAt.current = performance.now();
      openRef.current = false;
      setOpen(false);
    };
    window.addEventListener("keydown", onKey);

    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const navProps: React.ComponentProps<"nav"> = {
    onBlur: event => {
      if (!event.currentTarget.contains(event.relatedTarget)) hide();
    },
    onPointerEnter: () => {
      window.clearTimeout(closeTimer.current);
    },
    onPointerLeave: event => {
      if (event.pointerType !== "mouse") return;
      window.clearTimeout(closeTimer.current);
      closeTimer.current = window.setTimeout(hide, CLOSE_DELAY);
    },
    onPointerMove: event => {
      pointer.current = { x: event.clientX, y: event.clientY };
      if (activeRow.current?.contains(event.target as Node)) {
        anchor.current = pointer.current;
      }
      // Left the path to the card: the crossed row takes over now.
      const next = pending.current;
      if (next && !aimingAtCard()) apply(next.element, next.node, false);
    },
    ref: navRef,
  };

  return { cancelPending, card, cardRef, highlight, navProps, open, show };
};
