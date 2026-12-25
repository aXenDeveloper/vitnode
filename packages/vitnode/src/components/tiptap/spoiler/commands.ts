import { NodeRange } from "@tiptap/pm/model";
import { liftTarget } from "@tiptap/pm/transform";
import { type Editor, findParentNode } from "@tiptap/react";
import { RICH_TEXT_SPOILER_NODE } from "@vitnode/api/content/rich-text/spoiler";

/** Takes the spoiler at `pos` away and leaves everything it held in place. */
export const unwrapSpoiler = (editor: Editor, pos: number): boolean =>
  editor
    .chain()
    .focus()
    .command(({ dispatch, tr }) => {
      const node = tr.doc.nodeAt(pos);
      if (node?.type.name !== RICH_TEXT_SPOILER_NODE) return false;

      const start = tr.doc.resolve(pos + 1);
      const end = tr.doc.resolve(pos + 1 + node.content.size);
      const range = new NodeRange(start, end, start.depth);
      const target = liftTarget(range);
      if (target === null) return false;
      if (dispatch) tr.lift(range, target);

      return true;
    })
    .run();

export const toggleSpoiler = (editor: Editor): boolean => {
  const spoiler = findParentNode(
    node => node.type.name === RICH_TEXT_SPOILER_NODE,
  )(editor.state.selection);

  return spoiler
    ? unwrapSpoiler(editor, spoiler.pos)
    : editor.chain().focus().wrapIn(RICH_TEXT_SPOILER_NODE).run();
};
