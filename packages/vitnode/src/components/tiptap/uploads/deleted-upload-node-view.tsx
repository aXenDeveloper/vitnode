import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";

import { DeletedUpload } from "@/components/rich-text/deleted-upload";

export const DeletedUploadNodeView = ({
  node,
  selected,
}: Pick<ReactNodeViewProps, "node" | "selected">) => (
  <NodeViewWrapper
    data-drag-handle=""
    data-selected={selected ? "" : undefined}
  >
    <DeletedUpload attrs={node.attrs} type={node.type.name} />
  </NodeViewWrapper>
);
