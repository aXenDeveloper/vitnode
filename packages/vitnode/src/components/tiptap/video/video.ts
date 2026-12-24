import { mergeAttributes, Node, ReactNodeViewRenderer } from "@tiptap/react";
import { sanitizeRichTextSrc } from "@vitnode/api/content/rich-text/elements";
import { isEditorVideoMimeType } from "@vitnode/api/lib/shared/editor-uploads";

import { EDITOR_VIDEO_NODE } from "../uploads/flow";
import {
  mediaAttributes,
  mediaFigureAttributes,
  uploadAttribute,
  uploadStateAttributes,
} from "../uploads/node-attributes";
import { EditorVideoNodeView } from "./video-node-view";

const readVideoElement = (element: HTMLElement): HTMLVideoElement | null =>
  element instanceof HTMLVideoElement
    ? element
    : element.querySelector("video");

/**
 * An uploaded MP4 or WebM video, played in place with the browser's own
 * controls. Always registered so stored videos survive editing; new ones
 * arrive only through `EditorUploads` in an editor whose `uploads` allow
 * `videos` and whose session may upload them.
 */
export const EditorVideo = Node.create({
  name: EDITOR_VIDEO_NODE,
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      src: uploadAttribute<null | string>(null, element =>
        sanitizeRichTextSrc(readVideoElement(element)?.getAttribute("src")),
      ),
      name: uploadAttribute(
        "",
        element => readVideoElement(element)?.getAttribute("aria-label") ?? "",
      ),
      mimeType: uploadAttribute<null | string>(null, element => {
        const type = readVideoElement(element)?.getAttribute("data-mime-type");

        return isEditorVideoMimeType(type) ? type : null;
      }),
      size: { default: null, rendered: false },
      ...mediaAttributes(readVideoElement),
      ...uploadStateAttributes,
    };
  },

  parseHTML() {
    return [{ tag: "figure.tiptap-video" }, { tag: "video[src]" }];
  },

  renderHTML({ node }) {
    const src = sanitizeRichTextSrc(node.attrs.src);
    const video: Record<string, number | string> = {
      controls: "",
      playsinline: "",
      preload: "metadata",
      ...(src === null ? {} : { src }),
      ...(typeof node.attrs.name === "string" && node.attrs.name !== ""
        ? { "aria-label": node.attrs.name }
        : {}),
      ...(typeof node.attrs.fileId === "number"
        ? { "data-file-id": node.attrs.fileId }
        : {}),
      ...(isEditorVideoMimeType(node.attrs.mimeType)
        ? { "data-mime-type": node.attrs.mimeType }
        : {}),
      ...(typeof node.attrs.naturalWidth === "number" &&
      typeof node.attrs.naturalHeight === "number"
        ? { height: node.attrs.naturalHeight, width: node.attrs.naturalWidth }
        : {}),
    };

    return [
      "figure",
      mergeAttributes(
        { class: "tiptap-video" },
        mediaFigureAttributes(node.attrs),
      ),
      ["video", video],
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(EditorVideoNodeView);
  },
});
