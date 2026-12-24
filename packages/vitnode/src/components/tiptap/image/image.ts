import { mergeAttributes, Node, ReactNodeViewRenderer } from "@tiptap/react";
import { sanitizeRichTextSrc } from "@vitnode/api/content/rich-text/elements";
import {
  EDITOR_IMAGE_MAX_ALT_LENGTH,
  isEditorImageWrap,
} from "@vitnode/api/lib/shared/editor-uploads";

import { EDITOR_IMAGE_NODE } from "../uploads/flow";
import {
  mediaAttributes,
  mediaFigureAttributes,
  uploadAttribute,
  uploadStateAttributes,
} from "../uploads/node-attributes";
import { EditorImageNodeView } from "./image-node-view";

const readImageElement = (element: HTMLElement): HTMLImageElement | null =>
  element instanceof HTMLImageElement ? element : element.querySelector("img");

/**
 * A block image with alt text, a width in percent of the column and a text
 * wrap. Always registered so stored images survive editing; new ones arrive
 * only through `EditorUploads`, which the editor's `uploads` prop turns on.
 */
export const EditorImage = Node.create({
  name: EDITOR_IMAGE_NODE,
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      src: uploadAttribute<null | string>(null, element =>
        sanitizeRichTextSrc(readImageElement(element)?.getAttribute("src")),
      ),
      alt: uploadAttribute("", element =>
        (readImageElement(element)?.getAttribute("alt") ?? "").slice(
          0,
          EDITOR_IMAGE_MAX_ALT_LENGTH,
        ),
      ),
      ...mediaAttributes(readImageElement),
      wrap: uploadAttribute("none", element => {
        const wrap = element.getAttribute("data-wrap");

        return isEditorImageWrap(wrap) ? wrap : "none";
      }),
      ...uploadStateAttributes,
    };
  },

  parseHTML() {
    return [{ tag: "figure.tiptap-image" }, { tag: "img[src]" }];
  },

  renderHTML({ node }) {
    const wrap = isEditorImageWrap(node.attrs.wrap) ? node.attrs.wrap : "none";
    const img: Record<string, number | string> = {
      alt: typeof node.attrs.alt === "string" ? node.attrs.alt : "",
      loading: "lazy",
      ...(typeof node.attrs.src === "string" ? { src: node.attrs.src } : {}),
      ...(typeof node.attrs.fileId === "number"
        ? { "data-file-id": node.attrs.fileId }
        : {}),
      ...(typeof node.attrs.naturalWidth === "number" &&
      typeof node.attrs.naturalHeight === "number"
        ? { height: node.attrs.naturalHeight, width: node.attrs.naturalWidth }
        : {}),
    };

    return [
      "figure",
      mergeAttributes(
        { class: "tiptap-image", "data-wrap": wrap },
        mediaFigureAttributes(node.attrs),
      ),
      ["img", img],
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(EditorImageNodeView);
  },
});
