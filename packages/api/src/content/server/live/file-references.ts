import * as Y from "yjs";

import { parseContentId } from "@/content/ids";

import { DELETED_ATTRS, UPLOAD_NODE_TYPES } from "../file-documents";

const deletedAttributes = Object.entries(DELETED_ATTRS);

/** Collect remaining references in the same pass that marks deleted uploads. */
export const liveDocumentFiles = (
  doc: Y.Doc,
  deleted?: ReadonlySet<number>,
) => {
  const fileIds = new Set<number>();
  let changed = false;
  const elements = doc
    .getXmlFragment("default")
    .createTreeWalker(node => node instanceof Y.XmlElement);
  for (const child of elements) {
    if (
      !(child instanceof Y.XmlElement) ||
      !UPLOAD_NODE_TYPES.has(child.nodeName)
    )
      continue;

    const id = parseContentId("serial", child.getAttribute("fileId"));
    if (typeof id !== "number") continue;
    if (!deleted?.has(id)) {
      fileIds.add(id);
      continue;
    }
    const element: Y.XmlElement<Record<string, boolean | null | string>> =
      child;
    for (const [name, replacement] of deletedAttributes)
      element.setAttribute(name, replacement);
    changed = true;
  }
  return { changed, fileIds: [...fileIds] };
};

export const markDeletedFiles = (fileIds: readonly number[]) => {
  const deleted = new Set(fileIds);
  return (doc: Y.Doc): boolean =>
    doc.transact(() => liveDocumentFiles(doc, deleted).changed);
};
