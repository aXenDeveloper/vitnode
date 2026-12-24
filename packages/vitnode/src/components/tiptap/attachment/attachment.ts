import { mergeAttributes, Node, ReactNodeViewRenderer } from "@tiptap/react";
import { sanitizeRichTextHref } from "@vitnode/api/content/rich-text/elements";
import {
  editorAttachmentKindOf,
  editorAttachmentMeta,
  editorPositiveIntegerOf,
} from "@vitnode/api/lib/shared/editor-uploads";

import { EDITOR_ATTACHMENT_NODE } from "../uploads/flow";
import {
  uploadAttribute,
  uploadStateAttributes,
} from "../uploads/node-attributes";
import { EditorAttachmentNodeView } from "./attachment-node-view";

/**
 * A downloadable file card: PDF, Word, PowerPoint or ZIP. Always registered
 * so stored attachments survive editing; new ones arrive only through
 * `EditorUploads` in an editor whose `uploads` allow `files`.
 */
export const EditorAttachment = Node.create({
  name: EDITOR_ATTACHMENT_NODE,
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      src: uploadAttribute<null | string>(null, element =>
        sanitizeRichTextHref(element.getAttribute("href")),
      ),
      name: uploadAttribute(
        "",
        element =>
          element.querySelector(".tiptap-attachment-name")?.textContent ?? "",
      ),
      mimeType: uploadAttribute<null | string>(null, element =>
        element.getAttribute("type"),
      ),
      size: uploadAttribute<null | number>(null, element =>
        editorPositiveIntegerOf(element.getAttribute("data-size")),
      ),
      fileId: uploadAttribute<null | number>(null, element =>
        editorPositiveIntegerOf(element.getAttribute("data-file-id")),
      ),
      ...uploadStateAttributes,
    };
  },

  parseHTML() {
    return [{ priority: 100, tag: "a.tiptap-attachment" }];
  },

  renderHTML({ node }) {
    const name = typeof node.attrs.name === "string" ? node.attrs.name : "";
    const size = typeof node.attrs.size === "number" ? node.attrs.size : null;
    const mimeType =
      typeof node.attrs.mimeType === "string" ? node.attrs.mimeType : null;
    const href = sanitizeRichTextHref(node.attrs.src);

    return [
      "a",
      mergeAttributes({
        class: "tiptap-attachment",
        "data-kind": editorAttachmentKindOf(mimeType) ?? "file",
        rel: "noopener noreferrer nofollow",
        target: "_blank",
        ...(href ? { href } : {}),
        ...(typeof node.attrs.fileId === "number"
          ? { "data-file-id": node.attrs.fileId }
          : {}),
        ...(size === null ? {} : { "data-size": size }),
        ...(mimeType === null ? {} : { type: mimeType }),
      }),
      ["span", { class: "tiptap-attachment-name" }, name],
      [
        "span",
        { class: "tiptap-attachment-meta" },
        editorAttachmentMeta({ name, size }),
      ],
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(EditorAttachmentNodeView);
  },
});
