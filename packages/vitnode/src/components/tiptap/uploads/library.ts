import type { MediaFile } from "@vitnode/api/lib/media-contract";

import {
  editorUploadMaxBytes,
  type EditorUploadKind,
  type EditorUploadResult,
  isEditorAttachment,
  isEditorImageMimeType,
  isEditorVideoMimeType,
} from "@vitnode/api/lib/shared/editor-uploads";

/** Apply the current editor configuration and role before creating a document node. */
export const editorLibraryFile = (
  file: MediaFile,
  kinds: ReadonlySet<EditorUploadKind>,
): EditorUploadResult | null => {
  const { name, url, mimeType, size, id, dimensions } = file;
  if (!url || !mimeType || file.trashedAt) return null;
  const kind = isEditorImageMimeType(mimeType)
    ? "image"
    : isEditorVideoMimeType(mimeType)
      ? "video"
      : isEditorAttachment({ name, type: mimeType })
        ? "attachment"
        : null;

  if (!kind || !kinds.has(kind) || size > editorUploadMaxBytes(kind))
    return null;
  return {
    id,
    name,
    url,
    mimeType,
    size,
    kind,
    height: dimensions?.height ?? null,
    width: dimensions?.width ?? null,
  };
};
