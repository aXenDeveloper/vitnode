const FLIP_ID = "dnd-layout-flip";

const FLIP_TIMING: KeyframeAnimationOptions = {
  duration: 220,
  easing: "cubic-bezier(0.23, 1, 0.32, 1)",
};

export type LayoutSnapshot = ReadonlyMap<string, DOMRect>;

export interface LayoutFlipTarget {
  /**
   * No matching node contains another one. Lets the FLIP measure every node in
   * one layout pass and skip the ones that stay off screen. Leave it off for
   * nested nodes: a child is measured from inside its already offset parent.
   */
  flat?: boolean;
  keyOf: (node: HTMLElement) => string | undefined;
  selector: string;
}

const nodesIn = (root: HTMLElement, { selector }: LayoutFlipTarget) => [
  ...root.querySelectorAll<HTMLElement>(selector),
];

const moved = (from: number, to: number): boolean => Math.abs(from - to) > 0.5;

export const snapshotLayout = (
  root: HTMLElement | null,
  target: LayoutFlipTarget,
): LayoutSnapshot | null =>
  root === null
    ? null
    : new Map(
        nodesIn(root, target).map(node => [
          target.keyOf(node) ?? "",
          node.getBoundingClientRect(),
        ]),
      );

const playFrom = (node: HTMLElement, from: DOMRect, to: DOMRect): void => {
  const resized = moved(from.width, to.width) || moved(from.height, to.height);
  if (!resized && !moved(from.left, to.left) && !moved(from.top, to.top)) {
    return;
  }

  const size = (rect: DOMRect): Keyframe =>
    resized
      ? {
          height: `${rect.height}px`,
          minHeight: `${rect.height}px`,
          width: `${rect.width}px`,
        }
      : {};

  const animation = node.animate(
    [
      {
        transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)`,
        ...size(from),
      },
      { transform: "translate(0px, 0px)", ...size(to) },
    ],
    FLIP_TIMING,
  );
  animation.id = FLIP_ID;
};

/** Whether a measured box is within the viewport's height. */
export const isRectOnScreen = ({ bottom, top }: DOMRect): boolean =>
  bottom > 0 && top < window.innerHeight;

const playFlatFlip = (
  root: HTMLElement,
  before: LayoutSnapshot,
  target: LayoutFlipTarget,
): void => {
  for (const running of root.getAnimations({ subtree: true })) {
    if (running.id === FLIP_ID) running.cancel();
  }

  // Read every box before the first write: starting an animation dirties the
  // layout, so measuring in between would cost one layout per node.
  const moves = nodesIn(root, target).flatMap(node => {
    const from = before.get(target.keyOf(node) ?? "");
    if (!from) return [];
    const to = node.getBoundingClientRect();

    return isRectOnScreen(from) || isRectOnScreen(to)
      ? [{ from, node, to }]
      : [];
  });

  for (const { from, node, to } of moves) playFrom(node, from, to);
};

export const playLayoutFlip = (
  root: HTMLElement | null,
  before: LayoutSnapshot | null,
  target: LayoutFlipTarget,
): void => {
  if (root === null || before === null) return;
  if (target.flat) {
    playFlatFlip(root, before, target);

    return;
  }

  for (const node of nodesIn(root, target)) {
    const from = before.get(target.keyOf(node) ?? "");
    if (!from) continue;

    for (const running of node.getAnimations()) {
      if (running.id === FLIP_ID) running.cancel();
    }

    playFrom(node, from, node.getBoundingClientRect());
  }
};
