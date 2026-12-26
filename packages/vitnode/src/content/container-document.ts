import {
  isRichTextEmpty,
  zodRichTextDocument,
  type RichTextDocument,
} from "@vitnode/api/content/rich-text/document";

/** Parse optional localized container text. Invalid or empty documents fall back to the plain summary. */
export const readContainerDocument = (
  raw: unknown,
): RichTextDocument | null => {
  if (typeof raw !== "string" || !raw || raw.length > 32000) return null;
  try {
    const result = zodRichTextDocument.safeParse(JSON.parse(raw));
    return result.success && !isRichTextEmpty(result.data) ? result.data : null;
  } catch {
    return null;
  }
};
