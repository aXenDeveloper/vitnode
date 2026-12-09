import { useReducedMotion } from "motion/react";
import React from "react";

/** Rows already on screen moving to a new place: accelerate, then brake. */
const MOVE = { duration: 220, easing: "cubic-bezier(0.65, 0, 0.35, 1)" };
/** A row that just appeared settles in quickly. */
const ENTER = { duration: 150, easing: "cubic-bezier(0.32, 0.72, 0, 1)" };

/**
 * Where each row sits in the layout. `offsetLeft`/`offsetTop` leave out
 * transforms, so a glide or a drag in progress never skews the next one.
 */
const positionsOf = (list: HTMLElement) => {
  const positions = new Map<string, { x: number; y: number }>();
  for (const row of list.querySelectorAll<HTMLElement>(
    ":scope > [data-row-id]",
  )) {
    positions.set(row.dataset.rowId ?? "", {
      x: row.offsetLeft,
      y: row.offsetTop,
    });
  }

  return positions;
};

/**
 * Glides the rows of `listRef` (its `[data-row-id]` children) from where they
 * were to where they are whenever `orderKey` changes, so a move by a button
 * reads as a move: each row is measured before and after, and only the
 * difference is animated, with `transform` - no layout animation. A row that
 * just appeared fades in.
 *
 * Call `skipNext()` before a change that must not glide: one a drag already
 * animated, or one made from the keyboard, which never animates. Nothing
 * moves for users who prefer reduced motion.
 */
export const useFlipRows = (
  listRef: React.RefObject<HTMLElement | null>,
  orderKey: string,
) => {
  const reduceMotion = useReducedMotion();
  const previous = React.useRef<Map<string, { x: number; y: number }> | null>(
    null,
  );
  const previousKey = React.useRef(orderKey);
  const skip = React.useRef(false);

  React.useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const next = positionsOf(list);
    const before = previous.current;
    const changed = previousKey.current !== orderKey;
    previous.current = next;
    previousKey.current = orderKey;
    if (!changed || before === null) return;
    if (skip.current || reduceMotion) {
      skip.current = false;

      return;
    }

    for (const row of list.querySelectorAll<HTMLElement>(
      ":scope > [data-row-id]",
    )) {
      const id = row.dataset.rowId ?? "";
      const from = before.get(id);
      const to = next.get(id);
      if (!to) continue;
      if (!from) {
        row.animate([{ opacity: 0 }, { opacity: 1 }], ENTER);
        continue;
      }
      const dx = from.x - to.x;
      const dy = from.y - to.y;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      row.animate(
        [
          { transform: `translate(${String(dx)}px, ${String(dy)}px)` },
          { transform: "translate(0, 0)" },
        ],
        MOVE,
      );
    }
  });

  return React.useMemo(
    () => ({
      skipNext: () => {
        skip.current = true;
      },
    }),
    [],
  );
};

/** Lets a row's own controls ask the list not to glide the next change. */
export const FlipRowsContext = React.createContext<null | {
  skipNext: () => void;
}>(null);

/**
 * For a move button's click: a press from the keyboard (`detail` 0) moves
 * the row at once, as keyboard actions never animate.
 */
export const useSkipFlipFromKeyboard = () => {
  const flip = React.use(FlipRowsContext);

  return (event: React.MouseEvent) => {
    if (event.detail === 0) flip?.skipNext();
  };
};
