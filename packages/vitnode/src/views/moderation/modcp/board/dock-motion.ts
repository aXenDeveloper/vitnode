import { isRectOnScreen } from "@/lib/dnd/layout-flip";

const DOCK_MOTION_ID = "modcp-dock";

const DOCK_PARTS = "[data-dock-part]";

const EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

export type DockSnapshot = ReadonlyMap<HTMLElement, DOMRect>;

const partsOf = (root: HTMLElement) => [
  ...root.querySelectorAll<HTMLElement>(DOCK_PARTS),
];

// A card draws its border just outside its box, so the open edges of its clip
// leave room for it.
const CARD_BLEED = 2;

/** Where the board's parts are before the preview opens or closes. */
export const snapshotDock = (root: HTMLElement | null): DockSnapshot | null =>
  root === null
    ? null
    : new Map(partsOf(root).map(node => [node, node.getBoundingClientRect()]));

/**
 * Moves the board from its old layout to the new one while the docked preview
 * slides in or out. The layout changes once, up front; after that only
 * `transform`, `clip-path` and a column's flat backdrop change per frame.
 * Duration and easing match the preview's own transition in
 * `reports-workspace.tsx`, so their edges travel together.
 *
 * Parts are marked with `data-dock-part`: `column`, `tools`, and inside a
 * column its heading's `label`s and, in a grid or a list, each `card`.
 */
export const playDockMotion = (
  root: HTMLElement | null,
  before: DockSnapshot | null,
  isOpen: boolean,
): void => {
  if (root === null || before === null) return;

  for (const running of root.getAnimations({ subtree: true })) {
    if (running.id === DOCK_MOTION_ID) running.cancel();
  }

  const isRtl = getComputedStyle(root).direction === "rtl";
  const columnShift = new Map<Element, { x: number; y: number }>();
  // Read every box before the first write, so this costs one layout.
  const moves = partsOf(root).flatMap(node => {
    const from = before.get(node);
    if (!from) return [];
    const to = node.getBoundingClientRect();
    const part = node.dataset.dockPart;
    // Columns and cards hang from their start edge. The tools fill the row and
    // sit at its end, so only their end edge says how far they moved.
    const edge = (part !== "tools") === isRtl ? "right" : "left";
    const shift = { x: from[edge] - to[edge], y: from.top - to.top };
    // A part that grows is uncovered from its old size, so it never passes over
    // its neighbour. One that shrinks has nothing to hide.
    const grown = Math.max(0, to.width - from.width);

    if (part === "column") {
      columnShift.set(node, shift);

      return [
        {
          ...shift,
          bleed: 0,
          grownX: grown,
          grownY: 0,
          node,
          shrunk: Math.max(0, from.width - to.width),
        },
      ];
    }
    if (part === "tools") {
      return [{ ...shift, bleed: 0, grownX: 0, grownY: 0, node, shrunk: 0 }];
    }
    if (!isRectOnScreen(from) && !isRectOnScreen(to)) return [];

    // The column carries its content along; only the rest is the part's own.
    const column = node.closest('[data-dock-part="column"]');
    const carried = column === null ? undefined : columnShift.get(column);

    return [
      {
        bleed: CARD_BLEED,
        grownX: part === "card" ? grown : 0,
        grownY: part === "card" ? Math.max(0, to.height - from.height) : 0,
        node,
        shrunk: 0,
        x: shift.x - (carried?.x ?? 0),
        y: shift.y - (carried?.y ?? 0),
      },
    ];
  });

  const clipped = moves.map(move => ({
    ...move,
    radius:
      move.grownX < 0.5 && move.grownY < 0.5
        ? null
        : getComputedStyle(move.node).borderTopLeftRadius,
    surface:
      move.shrunk < 0.5 ? null : getComputedStyle(move.node).backgroundColor,
  }));

  for (const move of clipped) {
    const { bleed, grownX, grownY, node, radius, shrunk, surface, x, y } = move;
    if (
      Math.abs(x) < 0.5 &&
      Math.abs(y) < 0.5 &&
      radius === null &&
      surface === null
    ) {
      continue;
    }
    const clip = (endInset: number, bottomInset: number): Keyframe =>
      radius === null
        ? {}
        : {
            clipPath: isRtl
              ? `inset(${-bleed}px ${-bleed}px ${bottomInset}px ${endInset}px round ${radius})`
              : `inset(${-bleed}px ${endInset}px ${bottomInset}px ${-bleed}px round ${radius})`,
          };
    // A column that shrinks keeps its background out to the old edge: a shadow
    // moved sideways paints only what sticks out past the box.
    const backdrop = (offset: number): Keyframe =>
      surface === null
        ? {}
        : { boxShadow: `${isRtl ? -offset : offset}px 0 0 0 ${surface}` };

    const animation = node.animate(
      [
        {
          transform: `translate(${x}px, ${y}px)`,
          ...clip(grownX - bleed, grownY - bleed),
          ...backdrop(shrunk),
        },
        {
          transform: "translate(0px, 0px)",
          ...clip(-bleed, -bleed),
          ...backdrop(0),
        },
      ],
      { duration: isOpen ? 200 : 150, easing: EASING },
    );
    animation.id = DOCK_MOTION_ID;
  }
};
