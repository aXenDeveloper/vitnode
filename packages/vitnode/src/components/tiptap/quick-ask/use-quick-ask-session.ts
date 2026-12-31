import type { Editor } from "@tiptap/react";

import { NodeSelection } from "@tiptap/pm/state";
import React from "react";
// The typed text must be in the input before `requestSubmit` reads it.
// react-doctor-disable-next-line react-doctor/no-flush-sync
import { flushSync } from "react-dom";

import { quickAskControllerOf, setQuickAskHighlight } from "./extension";

export interface QuickAskRange {
  from: number;
  to: number;
}

export interface QuickAskSession {
  /** Whether the prompt owns focus; `false` while the editor keeps it (a fresh selection). */
  focus: boolean;
  id: number;
  /** `caret`: opened from `/`, or Mod+J without a selection. */
  mode: "caret" | "selection";
}

const SELECTION_SETTLE_MS = 220;

const isModKey = (event: KeyboardEvent) =>
  /mac|iphone|ipad/i.test(navigator.userAgent) ? event.metaKey : event.ctrlKey;

const clampPos = (editor: Editor, pos: number) =>
  Math.max(1, Math.min(pos, editor.state.doc.content.size - 1));

/**
 * The caret's rect, a one-line selection's rect, or for a multi-line selection
 * the whole selection's box across the text column, so a popover that flips
 * above lands above the first line instead of on the selection.
 */
const rangeRect = (editor: Editor, { from, to }: QuickAskRange): DOMRect => {
  const { view } = editor;
  try {
    const start = view.coordsAtPos(clampPos(editor, from));
    const end = view.coordsAtPos(clampPos(editor, to), -1);
    if (from === to) {
      return new DOMRect(start.left, start.top, 1, start.bottom - start.top);
    }
    if (Math.abs(start.top - end.top) < 4) {
      return new DOMRect(
        start.left,
        start.top,
        Math.max(1, end.right - start.left),
        end.bottom - end.top,
      );
    }
    const box = view.dom.getBoundingClientRect();
    const style = getComputedStyle(view.dom);
    const left = box.left + (Number.parseFloat(style.paddingLeft) || 0);
    const right = box.right - (Number.parseFloat(style.paddingRight) || 0);

    return new DOMRect(
      left,
      start.top,
      Math.max(1, right - left),
      end.bottom - start.top,
    );
  } catch {
    return view.dom.getBoundingClientRect();
  }
};

/** What was typed before the prompt had focus; `submit` means Enter was pressed. */
interface QuickAskTypedAhead {
  submit: boolean;
  text: string;
}

let sessionCounter = 0;

/**
 * Owns when Quick Ask is open and which range it works on. Opens from `/`,
 * Mod+J, or a settled text selection (which leaves focus
 * in the editor until `Tab` or a click moves it into the prompt).
 */
export const useQuickAskSession = (
  editor: Editor,
  { selectionTrigger }: { selectionTrigger: boolean },
) => {
  const controller = quickAskControllerOf(editor);
  const [session, setSession] = React.useState<null | QuickAskSession>(null);
  /** The session as of the last update, for handlers that run outside React. */
  const sessionRef = React.useRef<null | QuickAskSession>(null);
  const rangeRef = React.useRef<QuickAskRange>({ from: 0, to: 0 });
  /** Keys typed between opening and the prompt taking focus. */
  const bufferRef = React.useRef<QuickAskTypedAhead>({
    submit: false,
    text: "",
  });
  /** The selection Quick Ask was just closed on; it must not reopen on it. */
  const suppressRef = React.useRef<null | QuickAskRange>(null);
  /** The AI is writing or its answer is under review; see `hold`. */
  const heldRef = React.useRef(false);

  const update = React.useCallback(
    (next: null | QuickAskSession) => {
      sessionRef.current = next;
      setSession(next);
      // Keep the selection visible once focus leaves the editor for the prompt.
      if (next?.focus && next.mode === "selection") {
        setQuickAskHighlight(editor, { ...rangeRef.current, pulse: false });
      }
    },
    [editor],
  );

  const open = React.useCallback(
    (next: Omit<QuickAskSession, "id">, range: QuickAskRange) => {
      rangeRef.current = range;
      heldRef.current = false;
      bufferRef.current = { submit: false, text: "" };
      update({ ...next, id: ++sessionCounter });
    },
    [update],
  );

  const openAtSelection = React.useCallback(() => {
    const { empty, from, to } = editor.state.selection;
    open({ focus: true, mode: empty ? "caret" : "selection" }, { from, to });
  }, [editor, open]);

  const close = React.useCallback(
    ({
      literalSlash,
      restoreFocus,
    }: { literalSlash?: boolean; restoreFocus?: boolean } = {}) => {
      const current = sessionRef.current;
      update(null);
      setQuickAskHighlight(editor, null);
      if (!current) return;
      const { from, to } = rangeRef.current;
      if (literalSlash && current.mode === "caret") {
        editor.chain().focus().insertContentAt(from, "/").run();
      } else if (restoreFocus) {
        editor.chain().focus().setTextSelection({ from, to }).run();
      }
      const { selection } = editor.state;
      suppressRef.current = { from: selection.from, to: selection.to };
    },
    [editor, update],
  );

  // `/`, Mod+J, and Tab/Escape while a fresh selection's popover is open.
  React.useEffect(() => {
    controller.setHandlers({
      onKeyDown: event => {
        if (
          isModKey(event) &&
          !event.shiftKey &&
          !event.altKey &&
          event.key.toLowerCase() === "j"
        ) {
          openAtSelection();

          return true;
        }
        const current = sessionRef.current;
        if (
          current?.focus &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.altKey
        ) {
          // The prompt is about to take focus (keys only reach the editor
          // until it has): every key belongs to the prompt.
          const typed = bufferRef.current;
          if (event.key.length === 1) {
            typed.text += event.key;
          } else if (event.key === "Enter") {
            typed.submit = true;
          } else if (event.key === "Backspace") {
            if (typed.text) typed.text = typed.text.slice(0, -1);
            else close({ restoreFocus: true });
          } else if (event.key === "Escape") {
            close({ literalSlash: !typed.text, restoreFocus: true });
          }

          return true;
        }
        if (current && !current.focus) {
          if (event.key === "Tab" && !event.shiftKey) {
            update({ ...current, focus: true });

            return true;
          }
          if (event.key === "Escape") {
            close();

            return true;
          }
        }

        return false;
      },
      onSlash: pos => {
        open({ focus: true, mode: "caret" }, { from: pos, to: pos });
      },
    });

    return () => {
      controller.setHandlers({});
    };
  }, [close, controller, open, openAtSelection, update]);

  // A settled, non-empty text selection opens Quick Ask without taking focus.
  // The cleanup removes every listener, also the one `attach` moves to a new view.
  // react-doctor-disable-next-line react-doctor/effect-needs-cleanup
  React.useEffect(() => {
    let pointerDown = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const check = () => {
      if (pointerDown || editor.isDestroyed) return;
      const current = sessionRef.current;
      if (current && heldRef.current) return;
      if (current?.focus || current?.mode === "caret") return;
      const { doc, selection } = editor.state;
      const text = selection.empty
        ? ""
        : doc.textBetween(selection.from, selection.to, " ").trim();
      const suppressed =
        suppressRef.current?.from === selection.from &&
        suppressRef.current.to === selection.to;
      if (
        !selectionTrigger ||
        !text ||
        selection instanceof NodeSelection ||
        suppressed ||
        !editor.isFocused
      ) {
        if (!text) suppressRef.current = null;
        if (current) update(null);

        return;
      }
      rangeRef.current = { from: selection.from, to: selection.to };
      if (current) {
        // Same popover, new range: re-measure the anchor.
        window.dispatchEvent(new Event("resize"));
      } else {
        open({ focus: false, mode: "selection" }, rangeRef.current);
      }
    };

    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(check, SELECTION_SETTLE_MS);
    };
    const onPointerDown = () => {
      pointerDown = true;
      // A new pointer gesture is a deliberate selection, even of the same text.
      suppressRef.current = null;
    };
    const onPointerUp = () => {
      if (!pointerDown) return;
      pointerDown = false;
      schedule();
    };
    const onTransaction = ({
      transaction,
    }: {
      transaction: {
        docChanged: boolean;
        mapping: { map: (pos: number, assoc?: number) => number };
      };
    }) => {
      if (!transaction.docChanged) return;
      rangeRef.current = {
        from: transaction.mapping.map(rangeRef.current.from),
        to: transaction.mapping.map(rangeRef.current.to, -1),
      };
    };

    // The view can be missing here (re-shown after being hidden, before
    // `EditorContent` mounts it again), so attach on every mount.
    let dom: HTMLElement | null = null;
    const attach = () => {
      dom?.removeEventListener("pointerdown", onPointerDown);
      dom = editor.view.dom;
      dom.addEventListener("pointerdown", onPointerDown);
    };
    // `isDestroyed` is true while the editor has no view.
    if (!editor.isDestroyed) attach();
    editor.on("mount", attach);
    window.addEventListener("pointerup", onPointerUp);
    editor.on("selectionUpdate", schedule);
    editor.on("transaction", onTransaction);

    return () => {
      clearTimeout(timer);
      editor.off("mount", attach);
      dom?.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      editor.off("selectionUpdate", schedule);
      editor.off("transaction", onTransaction);
    };
  }, [editor, open, selectionTrigger, update]);

  const anchorKey = session ? session.id : null;
  const anchor = React.useMemo(
    () =>
      anchorKey === null
        ? null
        : { getBoundingClientRect: () => rangeRect(editor, rangeRef.current) },
    [anchorKey, editor],
  );

  return {
    anchor,
    close,
    /** Moves focus into the prompt (a click on it, for a fresh selection). */
    focusPrompt: () => {
      const current = sessionRef.current;
      if (current && !current.focus) update({ ...current, focus: true });
    },
    /**
     * Keeps the popover open through the selection changes the AI's own answer
     * causes, until the session closes.
     */
    hold: () => {
      heldRef.current = true;
    },
    /** The live range, mapped through every edit since opening. */
    range: () => rangeRef.current,
    /** Re-measures the anchor after the range moved (Floating UI listens to resize). */
    reposition: () => {
      window.dispatchEvent(new Event("resize"));
    },
    session,
    setRange: (range: QuickAskRange) => {
      rangeRef.current = range;
    },
    takeBuffer: (): QuickAskTypedAhead => {
      const typed = bufferRef.current;
      bufferRef.current = { submit: false, text: "" };

      return typed;
    },
  };
};

export type QuickAskSessionApi = ReturnType<typeof useQuickAskSession>;

/**
 * Focuses the prompt when the session asks for it. On a fresh popover it waits
 * for Floating UI to place it first (focusing earlier makes the browser scroll
 * to where the portal lands) and pins the scroll position; keys typed in the
 * meantime are handed to `onBuffered`, and an Enter among them submits the
 * prompt's form. An already placed popover (Tab) focuses at once, so the next
 * key can't overwrite the selection.
 */
export const usePromptFocus = (
  quickAsk: QuickAskSessionApi,
  inputRef: React.RefObject<HTMLInputElement | null>,
  onBuffered: (text: string) => void,
) => {
  const id = quickAsk.session?.id;
  const focus = quickAsk.session?.focus;
  /** The session as last seen here, to tell a Tab into a shown popover from a fresh open. */
  const seenRef = React.useRef<{ focus?: boolean; id?: number }>({});
  const takeBuffer = quickAsk.takeBuffer;
  const flush = React.useEffectEvent(() => {
    const typed = takeBuffer();
    if (typed.text) flushSync(() => onBuffered(typed.text));

    return typed.submit;
  });

  React.useLayoutEffect(() => {
    // Only a popover that was already showing unfocused is placed for sure
    // (StrictMode re-runs this effect on mount, so "seen this id" isn't enough).
    const tabbedIn =
      seenRef.current.id === id && seenRef.current.focus === false;
    seenRef.current = { focus, id };
    if (!focus) return;
    if (tabbedIn) {
      inputRef.current?.focus({ preventScroll: true });

      return;
    }
    const y = window.scrollY;
    const pin = () => {
      if (Math.abs(window.scrollY - y) > 1) {
        window.scrollTo({ behavior: "instant", top: y });
      }
    };
    let frame = requestAnimationFrame(() => {
      pin();
      frame = requestAnimationFrame(() => {
        const submit = flush();
        inputRef.current?.focus({ preventScroll: true });
        pin();
        if (submit) inputRef.current?.form?.requestSubmit();
      });
    });
    window.addEventListener("scroll", pin);
    const stopPin = setTimeout(() => {
      window.removeEventListener("scroll", pin);
    }, 400);

    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(stopPin);
      window.removeEventListener("scroll", pin);
    };
  }, [id, focus, inputRef]);
};
