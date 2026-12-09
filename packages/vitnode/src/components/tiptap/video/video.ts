import { mergeAttributes, Node, ReactNodeViewRenderer } from "@tiptap/react";
import {
  sanitizeRichTextAlign,
  sanitizeRichTextSrc,
} from "@vitnode/api/content/rich-text/elements";
import {
  editorPositiveIntegerOf,
  isEditorVideoMimeType,
  normalizeEditorImageWidth,
} from "@vitnode/api/lib/shared/editor-uploads";

import { EDITOR_VIDEO_NODE } from "../uploads/flow";
import { EditorVideoNodeView } from "./video-node-view";

const readVideoElement = (element: HTMLElement): HTMLVideoElement | null =>
  element instanceof HTMLVideoElement
    ? element
    : element.querySelector("video");

const hidden = () => ({});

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
      src: {
        default: null,
        parseHTML: element =>
          sanitizeRichTextSrc(readVideoElement(element)?.getAttribute("src")),
        renderHTML: hidden,
      },
      name: {
        default: "",
        parseHTML: element =>
          readVideoElement(element)?.getAttribute("aria-label") ?? "",
        renderHTML: hidden,
      },
      mimeType: {
        default: null,
        parseHTML: element => {
          const type =
            readVideoElement(element)?.getAttribute("data-mime-type");

          return isEditorVideoMimeType(type) ? type : null;
        },
        renderHTML: hidden,
      },
      size: {
        default: null,
        rendered: false,
      },
      fileId: {
        default: null,
        parseHTML: element =>
          editorPositiveIntegerOf(
            readVideoElement(element)?.getAttribute("data-file-id") ?? null,
          ),
        renderHTML: hidden,
      },
      // The video's own size, read from the file on upload, so the player
      // keeps its ratio before the metadata loads.
      naturalWidth: {
        default: null,
        parseHTML: element =>
          editorPositiveIntegerOf(
            readVideoElement(element)?.getAttribute("width") ?? null,
          ),
        renderHTML: hidden,
      },
      naturalHeight: {
        default: null,
        parseHTML: element =>
          editorPositiveIntegerOf(
            readVideoElement(element)?.getAttribute("height") ?? null,
          ),
        renderHTML: hidden,
      },
      width: {
        default: null,
        parseHTML: element =>
          normalizeEditorImageWidth(
            element instanceof HTMLVideoElement
              ? null
              : element.style.width.replace("%", ""),
          ),
        renderHTML: hidden,
      },
      deleted: {
        default: false,
        parseHTML: element => element.getAttribute("data-deleted") === "true",
        renderHTML: hidden,
      },
      uploadId: {
        default: null,
        rendered: false,
      },
    };
  },

  parseHTML() {
    return [{ tag: "figure.tiptap-video" }, { tag: "video[src]" }];
  },

  renderHTML({ node }) {
    const width = normalizeEditorImageWidth(node.attrs.width);
    const align = sanitizeRichTextAlign(node.attrs.textAlign);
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
    const style = [
      align === null ? "" : `text-align: ${align}`,
      width === null ? "" : `width: ${width}%`,
    ]
      .filter(Boolean)
      .join("; ");

    return [
      "figure",
      mergeAttributes(
        { class: "tiptap-video" },
        align === null ? {} : { "data-align": align },
        style === "" ? {} : { style },
      ),
      ["video", video],
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(EditorVideoNodeView);
  },
});
