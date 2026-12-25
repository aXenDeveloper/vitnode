import { TrailingNode } from "@tiptap/extensions";
import { createDocument } from "@tiptap/react";

/**
 * Keeps an empty paragraph after a last block people can't type past, such as
 * a list or an image.
 *
 * Tiptap's own extension adds it with the first transaction, which is often
 * the one a focus dispatches. On touch devices `chain().focus()` focuses right
 * away, so the document changed under the open chain and `run()` threw
 * "Applying a mismatched transaction". Here the editor starts with the
 * paragraph, so opening or focusing it changes nothing and emits no update.
 */
export const TrailingParagraph = TrailingNode.extend({
  addOptions() {
    return { node: "paragraph", notAfter: ["paragraph"] };
  },

  onBeforeCreate() {
    const { options, schema } = this.editor;
    const { paragraph } = schema.nodes;
    const doc = createDocument(options.content, schema, options.parseOptions);

    if (doc.lastChild?.type === paragraph) return;

    options.content = doc
      .copy(doc.content.addToEnd(paragraph.create()))
      .toJSON();
  },
});
