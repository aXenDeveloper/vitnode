import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import {
  richTextGiphyOf,
  sanitizeRichTextAlign,
} from "@vitnode/api/content/rich-text/elements";

import { useGiphyPlayback } from "@/components/rich-text/giphy-gif";

/** A click selects the GIF, like any block, and also pauses or plays it. */
export const EditorGiphyNodeView = ({ node, selected }: ReactNodeViewProps) => {
  const { picture, toggle } = useGiphyPlayback(richTextGiphyOf(node.attrs));

  return (
    <NodeViewWrapper
      as="figure"
      className="tiptap-giphy cursor-pointer"
      data-align={sanitizeRichTextAlign(node.attrs.textAlign) ?? undefined}
      data-drag-handle=""
      data-selected={selected ? "" : undefined}
      onClick={toggle}
    >
      {picture}
    </NodeViewWrapper>
  );
};
