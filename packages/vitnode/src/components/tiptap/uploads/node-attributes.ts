import { sanitizeRichTextAlign } from "@vitnode/api/content/rich-text/elements";
import {
  editorPositiveIntegerOf,
  normalizeEditorImageWidth,
} from "@vitnode/api/lib/shared/editor-uploads";

/** A node attribute whose HTML is written by the node's own `renderHTML`. */
export const uploadAttribute = <TValue>(
  fallback: TValue,
  parseHTML: (element: HTMLElement) => TValue,
) => ({ default: fallback, parseHTML, renderHTML: () => ({}) });

export const uploadStateAttributes = {
  deleted: uploadAttribute(
    false,
    element => element.getAttribute("data-deleted") === "true",
  ),
  uploadId: { default: null, rendered: false },
};

/** What an image and a video share. `mediaOf` finds the `img` or `video` in a pasted element. */
export const mediaAttributes = (
  mediaOf: (element: HTMLElement) => HTMLElement | null,
) => {
  const integer = (name: string) =>
    uploadAttribute<null | number>(null, element =>
      editorPositiveIntegerOf(mediaOf(element)?.getAttribute(name) ?? null),
    );

  return {
    fileId: integer("data-file-id"),
    naturalWidth: integer("width"),
    naturalHeight: integer("height"),
    width: uploadAttribute<null | number>(null, element =>
      normalizeEditorImageWidth(
        mediaOf(element) === element
          ? null
          : element.style.width.replace("%", ""),
      ),
    ),
  };
};

/** The alignment and width a media node's `figure` carries. */
export const mediaFigureAttributes = (
  attrs: Record<string, unknown>,
): Record<string, string> => {
  const width = normalizeEditorImageWidth(attrs.width);
  const align = sanitizeRichTextAlign(attrs.textAlign);
  const style = [
    align === null ? "" : `text-align: ${align}`,
    width === null ? "" : `width: ${width}%`,
  ]
    .filter(Boolean)
    .join("; ");

  return {
    ...(align === null ? {} : { "data-align": align }),
    ...(style === "" ? {} : { style }),
  };
};
