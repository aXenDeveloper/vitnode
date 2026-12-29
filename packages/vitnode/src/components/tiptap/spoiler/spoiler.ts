import {
  mergeAttributes,
  Node,
  ReactNodeViewRenderer,
  wrappingInputRule,
} from "@tiptap/react";
import { RICH_TEXT_SPOILER_NODE } from "@vitnode/api/content/rich-text/spoiler";

import { SpoilerNodeView } from "./spoiler-node-view";

/** `[hide]` and `[spoiler]`, as forum members know them from BBCode. */
const SPOILER_TAG = /^\[(?:hide|spoiler)\]$/i;

export const EditorSpoiler = Node.create({
  name: RICH_TEXT_SPOILER_NODE,
  group: "block",
  content: "block+",
  defining: true,

  parseHTML() {
    return [{ tag: "details.tiptap-spoiler", contentElement: "div" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "details",
      mergeAttributes(HTMLAttributes, { class: "tiptap-spoiler" }),
      ["summary", {}, "Spoiler"],
      ["div", {}, 0],
    ];
  },

  addInputRules() {
    return [
      wrappingInputRule({
        find: SPOILER_TAG,
        // Two spoilers in a row stay two.
        joinPredicate: () => false,
        type: this.type,
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(SpoilerNodeView);
  },
});
