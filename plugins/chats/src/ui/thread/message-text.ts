import type {
  RichTextDocument,
  RichTextNode,
} from "@vitnode/api/content/rich-text/document";

import { bodyToText } from "../composer/body";

const SPOILER_MASK = "▒▒▒";

const maskSpoilers = (node: RichTextNode): RichTextNode =>
  node.marks?.some(mark => mark.type === "spoiler")
    ? { text: SPOILER_MASK, type: "text" }
    : node.content
      ? { ...node, content: node.content.map(maskSpoilers) }
      : node;

/** A message as plain text to copy. Text a sender hid stays hidden. */
export const copyableText = (body: null | RichTextDocument): string =>
  body ? bodyToText(maskSpoilers(body)).trim() : "";
