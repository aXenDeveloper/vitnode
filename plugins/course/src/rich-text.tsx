import {
  type RichTextDocument,
  zodRichTextDocument,
} from "@vitnode/api/content/rich-text/document";
import { RichTextContent } from "@vitnode/core/components/rich-text";

/** Display simple imported text and Tiptap documents with the same safe renderer. */
export const blockDocument = (text: string): RichTextDocument => {
  if (text.startsWith("{")) {
    try {
      const parsed = zodRichTextDocument.safeParse(JSON.parse(text));
      if (parsed.success) return parsed.data;
    } catch {
      // An example can legitimately start with a brace.
    }
  }

  return {
    type: "doc",
    content: text.split("\n").map(line => ({
      type: "paragraph",
      content: line ? [{ type: "text", text: line }] : [],
    })),
  };
};

/** Learner-side content is rendered without loading the authoring editor. */
export const TextBlock = ({ text }: { text: string }) => (
  <RichTextContent content={blockDocument(text)} />
);
