import type { Editor } from "@tiptap/react";

import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { Extension } from "@tiptap/react";

interface QuickAskHandlers {
  /** Keys while the editor has focus; return `true` when handled. */
  onKeyDown?: (event: KeyboardEvent) => boolean;
  /** `/` typed at a line start or after whitespace, at `pos`. */
  onSlash?: (pos: number) => void;
}

/**
 * Connects the Quick Ask extension to the popover of one editor. The popover
 * registers its handlers; until it does, `/` types normally.
 */
export class QuickAskController {
  handlers: QuickAskHandlers = {};

  setHandlers(handlers: QuickAskHandlers) {
    this.handlers = handlers;
  }
}

const controllers = new WeakMap<Editor, QuickAskController>();

/** The {@link QuickAskController} of an editor, created on first use. */
export const quickAskControllerOf = (editor: Editor): QuickAskController => {
  let controller = controllers.get(editor);
  if (!controller) {
    controller = new QuickAskController();
    controllers.set(editor, controller);
  }

  return controller;
};

interface Highlight {
  /** Flashes once and settles: new text just landed here. */
  flash?: boolean;
  from: number;
  /** Pulses while an answer is being written for this range. */
  pulse: boolean;
  to: number;
}

const highlightKey = new PluginKey<Highlight | null>("quickAskHighlight");

/**
 * Highlights the range Quick Ask works on, so it stays visible once focus
 * moves into the popover. `null` clears it. Not part of undo history.
 */
export const setQuickAskHighlight = (
  editor: Editor,
  highlight: Highlight | null,
) => {
  if (editor.isDestroyed) return;
  editor.view.dispatch(
    editor.state.tr
      .setMeta(highlightKey, { highlight })
      .setMeta("addToHistory", false),
  );
};

const highlightPlugin = () =>
  new Plugin<Highlight | null>({
    key: highlightKey,
    state: {
      init: () => null,
      apply: (tr, value) => {
        const meta = tr.getMeta(highlightKey) as
          | undefined
          | { highlight: Highlight | null };
        if (meta) return meta.highlight;
        if (!value || !tr.docChanged) return value;

        return {
          ...value,
          from: tr.mapping.map(value.from),
          to: tr.mapping.map(value.to, -1),
        };
      },
    },
    props: {
      decorations: state => {
        const value = highlightKey.getState(state);
        if (!value || value.to <= value.from) return null;

        return DecorationSet.create(state.doc, [
          Decoration.inline(value.from, value.to, {
            // Keyframes live in tiptap.css.
            class: value.pulse
              ? "quick-ask-writing"
              : value.flash
                ? "quick-ask-written"
                : "quick-ask-selected",
          }),
        ]);
      },
    },
  });

/**
 * Opens Quick Ask from `/` (at a line start or after whitespace, outside code)
 * and forwards editor keys to the popover. Runs before the other extensions so
 * the `/` never reaches the document while the popover takes it.
 */
export const QuickAsk = Extension.create({
  name: "quickAsk",
  priority: 1000,
  addProseMirrorPlugins() {
    const controller = quickAskControllerOf(this.editor);

    return [
      new Plugin({
        key: new PluginKey("quickAskTrigger"),
        props: {
          handleTextInput: (view, from, to, text) => {
            const onSlash = controller.handlers.onSlash;
            if (text !== "/" || from !== to || !onSlash) return false;
            const $from = view.state.doc.resolve(from);
            if ($from.parent.type.spec.code) return false;
            const before = $from.parent.textBetween(
              Math.max(0, $from.parentOffset - 1),
              $from.parentOffset,
              undefined,
              "￼",
            );
            if (before && !/\s/.test(before)) return false;
            onSlash(from);

            return true;
          },
          handleKeyDown: (_view, event) =>
            controller.handlers.onKeyDown?.(event) ?? false,
        },
      }),
      highlightPlugin(),
    ];
  },
});
