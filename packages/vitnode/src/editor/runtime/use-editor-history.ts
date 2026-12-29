import { useCallback, useEffect, useReducer, useRef } from "react";

import type { VisualEditorAction } from "../state/types";

import { undoShortcutOf } from "../../lib/undo-shortcut";
import { historyReducer, initialHistory } from "../state/history";

export const useEditorHistory = (enabled: boolean) => {
  const [history, send] = useReducer(historyReducer, initialHistory);
  const gesture = useRef<number | null>(null);
  const dispatch = useCallback((action: VisualEditorAction) => {
    send({ action, at: Date.now(), gesture: gesture.current });
  }, []);
  const canUndo = enabled && history.previous.length > 0;
  const canRedo = enabled && history.next.length > 0;
  const undo = useCallback(() => send("undo"), []);
  const redo = useCallback(() => send("redo"), []);

  useEffect(() => {
    if (!enabled) return;
    const start = (event: PointerEvent) => {
      if (event.isPrimary) gesture.current = event.timeStamp;
    };
    const end = () => {
      gesture.current = null;
    };
    window.addEventListener("pointerdown", start, true);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);

    return () => {
      end();
      window.removeEventListener("pointerdown", start, true);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }, [enabled]);
  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      const shortcut = undoShortcutOf(event);
      if (shortcut === null) return;
      if (shortcut === "redo" ? !canRedo : !canUndo) return;
      event.preventDefault();
      if (shortcut === "redo") redo();
      else undo();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [enabled, canRedo, canUndo, undo, redo]);
  return { state: history.current, dispatch, canUndo, canRedo, undo, redo };
};
