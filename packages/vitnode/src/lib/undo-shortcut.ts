const KEEPS_OWN_UNDO =
  'input, textarea, select, [contenteditable], [role="textbox"], [role="dialog"], [role="alertdialog"]';

/**
 * What a key press asks of a canvas with its own history: Ctrl/Cmd+Z, with
 * Shift or Ctrl/Cmd+Y for redo. `null` for any other key, and inside text
 * fields and dialogs, which keep the browser's undo.
 */
export const undoShortcutOf = (
  event: KeyboardEvent,
): "redo" | "undo" | null => {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    !(event.metaKey || event.ctrlKey) ||
    (event.target instanceof Element && event.target.closest(KEEPS_OWN_UNDO))
  ) {
    return null;
  }

  const key = event.key.toLowerCase();
  if (key === "y") return "redo";
  if (key !== "z") return null;

  return event.shiftKey ? "redo" : "undo";
};
