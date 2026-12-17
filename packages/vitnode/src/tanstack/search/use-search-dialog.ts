import { cn } from "cn";
import React from "react";

const DIALOG_CLASS_NAME =
  "top-[calc(var(--visual-viewport-top,0px)+1rem)] max-h-none origin-top translate-y-0 gap-0 overflow-visible rounded-none border-0 bg-transparent p-0 shadow-none ring-0 ring-offset-0 inset-ring-0 transition-[opacity,scale,translate,top] outline-none [--search-results-max-height:calc(var(--visual-viewport-height,100dvh)-10rem)] data-ending-style:-translate-y-1 data-ending-style:scale-98 data-starting-style:-translate-y-2 data-starting-style:scale-97 sm:top-[calc(var(--visual-viewport-top,0px)+6rem)] sm:max-w-2xl starting:-translate-y-2 starting:scale-97";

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
 * <Dialog open={search.open} onOpenChange={search.changeOpen}>
 *   <DialogContent {...search.dialogProps} showCloseButton={false} />
 * </Dialog>
 */
export const useSearchDialog = ({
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

  const changeOpen = (nextOpen: boolean) => {
    if (nextOpen === open) return;
    if (nextOpen) void prepare();
    setOpen(nextOpen);
  };

  /**
   * For keyboard shortcuts: opens at once, without the dialog's entrance, so
   * keys typed right after the shortcut land in the field.
   */
  const toggleFromKeyboard = (nextOpen: boolean) => {
    if (!nextOpen || nextOpen === open) {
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
      className: cn(DIALOG_CLASS_NAME, instant && INSTANT_DIALOG_CLASS_NAME),
      overlayClassName: cn(
        "supports-backdrop-filter:backdrop-blur-none",
        instant && "transition-none data-starting-style:opacity-100",
      ),
    },
    open,
  };
};
