import { cn } from "cn";
import React from "react";
import { flushSync } from "react-dom";

import { HEADER_VIEW_TRANSITION_NAMES } from "../view-transitions";

/** How long opening waits for `prepare` before morphing into a skeleton. */
const PREPARE_BUDGET_MS = 250;

type SearchMorphTarget = "dialog" | "trigger";

const MORPH_DIRECTION_ATTRIBUTE = "data-header-search-morph";

const DIALOG_CLASS_NAME =
  "top-4 max-h-none origin-top translate-y-0 gap-0 overflow-visible rounded-none border-0 bg-transparent p-0 shadow-none ring-0 ring-offset-0 inset-ring-0 transition-[opacity,scale,translate] outline-none data-ending-style:-translate-y-1 data-ending-style:scale-98 data-starting-style:-translate-y-2 data-starting-style:scale-97 sm:top-24 sm:max-w-2xl starting:-translate-y-2 starting:scale-97";

const MORPHING_DIALOG_CLASS_NAME =
  "transition-none *:backdrop-blur-none data-starting-style:translate-y-0 data-starting-style:scale-100 data-starting-style:opacity-100";

// A shortcut-opened palette is a high-frequency, keyboard-initiated action: it
// appears in its final state at once, without an entrance.
const INSTANT_DIALOG_CLASS_NAME =
  "transition-none data-starting-style:translate-y-0 data-starting-style:scale-100 data-starting-style:opacity-100 starting:translate-y-0 starting:scale-100";

const MORPHING_SCRIM_CLASS_NAME =
  "duration-0 data-closed:duration-0 data-closed:opacity-0";

const waitFor = async (ms: number) =>
  await new Promise<void>(resolve => {
    setTimeout(resolve, ms);
  });

const canMorph = (): boolean =>
  "startViewTransition" in document &&
  !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A search trigger that grows into its dialog, and shrinks back on close,
 * through a view transition - the motion the public header search and the
 * AdminCP palette share.
 *
 * Opening first runs `prepare` (lazy-load the panel, warm its data) for up to
 * 250ms so the morph lands on real content rather than a skeleton. Without
 * view transitions, or with reduced motion, it falls back to the dialog's own
 * fade. Use one per page: the transition name and the CSS in
 * `view-transitions.css` are shared.
 *
 * @example
 * const morph = useSearchMorph({ prepare });
 * <Button style={morph.triggerStyle} onClick={() => morph.changeOpen(true)} />
 * <Dialog open={morph.open} onOpenChange={morph.changeOpen}>
 *   <DialogContent {...morph.dialogProps} showCloseButton={false} />
 * </Dialog>
 */
export const useSearchMorph = ({
  prepare,
}: {
  prepare: () => Promise<void>;
}) => {
  const [open, setOpenState] = React.useState(false);
  const [instant, setInstant] = React.useState(false);
  const setOpen = (nextOpen: boolean) => {
    // Only the opening is instant; the exit keeps its motion.
    if (!nextOpen) setInstant(false);
    setOpenState(nextOpen);
  };
  const [morphTarget, setMorphTarget] =
    React.useState<null | SearchMorphTarget>(null);
  const morphRef = React.useRef<null | ViewTransition>(null);
  const openingRef = React.useRef(false);

  const morphName = (target: SearchMorphTarget) =>
    morphTarget === target ? HEADER_VIEW_TRANSITION_NAMES.search : undefined;

  const morph = (nextOpen: boolean) => {
    const root = document.documentElement;
    flushSync(() => setMorphTarget(nextOpen ? "trigger" : "dialog"));
    root.setAttribute(MORPH_DIRECTION_ATTRIBUTE, nextOpen ? "open" : "close");

    const transition = document.startViewTransition(() => {
      flushSync(() => {
        setMorphTarget(nextOpen ? "dialog" : "trigger");
        setOpen(nextOpen);
      });
    });
    morphRef.current = transition;

    void transition.finished.finally(() => {
      if (morphRef.current !== transition) return;

      morphRef.current = null;
      root.removeAttribute(MORPH_DIRECTION_ATTRIBUTE);
      setMorphTarget(null);
    });
  };

  const changeOpen = (nextOpen: boolean) => {
    if (nextOpen === open || openingRef.current) return;
    if (!canMorph()) {
      if (nextOpen) void prepare();
      setOpen(nextOpen);

      return;
    }
    if (!nextOpen) {
      morph(false);

      return;
    }

    openingRef.current = true;
    void Promise.race([prepare(), waitFor(PREPARE_BUDGET_MS)]).then(() => {
      openingRef.current = false;
      morph(true);
    });
  };

  /**
   * For keyboard shortcuts: opens at once, without the morph or the dialog's
   * entrance, so keys typed right after the shortcut land in the field.
   * Closing still morphs back.
   */
  const toggleFromKeyboard = (nextOpen: boolean) => {
    if (!nextOpen || nextOpen === open || openingRef.current) {
      changeOpen(nextOpen);

      return;
    }
    void prepare();
    setInstant(true);
    setOpen(true);
  };

  return {
    changeOpen,
    toggleFromKeyboard,
    /** Closes with the dialog's own exit, e.g. before navigating away. */
    close: () => setOpen(false),
    dialogProps: {
      className: cn(
        DIALOG_CLASS_NAME,
        instant && INSTANT_DIALOG_CLASS_NAME,
        morphTarget && MORPHING_DIALOG_CLASS_NAME,
        morphTarget === "trigger" && "invisible",
      ),
      overlayClassName: cn(
        "supports-backdrop-filter:backdrop-blur-none",
        instant && "transition-none data-starting-style:opacity-100",
        morphTarget && MORPHING_SCRIM_CLASS_NAME,
      ),
      style: { viewTransitionName: morphName("dialog") },
    },
    open,
    triggerStyle: { viewTransitionName: morphName("trigger") },
  };
};
