import React from "react";

const DIALOG_CLASS_NAME =
  "top-4 max-h-none origin-top translate-y-0 gap-0 overflow-visible rounded-none border-0 bg-transparent p-0 shadow-none ring-0 ring-offset-0 inset-ring-0 transition-[opacity,scale,translate] outline-none data-ending-style:-translate-y-1 data-ending-style:scale-98 data-starting-style:-translate-y-2 data-starting-style:scale-97 sm:top-[min(6rem,12dvh)] sm:max-w-2xl starting:-translate-y-2 starting:scale-97 motion-reduce:data-ending-style:translate-y-0 motion-reduce:data-starting-style:translate-y-0 motion-reduce:starting:translate-y-0 motion-reduce:starting:scale-100";

// A shortcut-opened palette is a high-frequency, keyboard-initiated action: it
// appears in its final state at once, without an entrance.
const INSTANT_DIALOG_CLASS_NAME =
  "transition-none data-starting-style:translate-y-0 data-starting-style:scale-100 data-starting-style:opacity-100 starting:translate-y-0 starting:scale-100";

/**
 * The open state and dialog props of a search palette - the public header
 * search and the AdminCP palette share them. Opening runs `prepare`
 * (lazy-load the panel, warm its data) and the dialog fades in.
 *
 * @example
 * const search = useSearchDialog({ prepare });
 * <Button onClick={() => search.changeOpen(true)} />
 * {search.mounted && <Dialog open={search.open} onOpenChange={search.changeOpen}>
 *   <DialogContent {...search.dialogProps} showCloseButton={false} />
 * </Dialog>}
 */
export const useSearchDialog = ({
  prepare,
}: {
  prepare: () => Promise<void>;
}) => {
  // Mount on first open, then keep the palette through its exit and focus return.
  const [state, setState] = React.useState<
    "closed" | "instant" | "open" | null
  >(null);
  const instant = state === "instant";
  const open = state === "open" || instant;

  const change = (nextOpen: boolean, mode: "instant" | "open") => {
    if (nextOpen === open) return;
    if (nextOpen) void prepare();
    setState(nextOpen ? mode : "closed");
  };

  return {
    changeOpen: (nextOpen: boolean) => change(nextOpen, "open"),
    toggleFromKeyboard: (nextOpen: boolean) => change(nextOpen, "instant"),
    /** Closes with the dialog's own exit, e.g. before navigating away. */
    close: () => setState("closed"),
    mounted: state !== null,
    dialogProps: {
      // DialogContent and DialogOverlay merge their classes when mounted.
      className: instant
        ? `${DIALOG_CLASS_NAME} ${INSTANT_DIALOG_CLASS_NAME}`
        : DIALOG_CLASS_NAME,
      overlayClassName: instant
        ? "supports-backdrop-filter:backdrop-blur-none transition-none data-starting-style:opacity-100"
        : "supports-backdrop-filter:backdrop-blur-none",
    },
    open,
  };
};
