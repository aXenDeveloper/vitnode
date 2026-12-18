import type { RichTextNode } from "./document";

import {
  RICH_TEXT_SLOT,
  RICH_TEXT_VOID_TAGS,
  type RichTextElement,
  richTextMarkElement,
  richTextNodeElement,
} from "./elements";

const HTML_MAX_DEPTH = 256;

const ESCAPES: Readonly<Record<string, string>> = {
  '"': "&quot;",
  "&": "&amp;",
  "'": "&#39;",
  "<": "&lt;",
  ">": "&gt;",
};

export const escapeRichTextHtml = (value: string): string =>
  value.replace(/["&'<>]/g, char => ESCAPES[char] ?? char);

const kebab = (name: string): string =>
  name.replace(/[A-Z]/g, char => `-${char.toLowerCase()}`);

const openTag = (element: RichTextElement): string => {
  let tag = `<${element.tag}`;
  if (element.attrs) {
    for (const [name, value] of Object.entries(element.attrs)) {
      if (value === false) continue;
      tag +=
        value === true
          ? ` ${name}`
          : ` ${name}="${escapeRichTextHtml(String(value))}"`;
    }
  }
  if (element.style) {
    const style = Object.entries(element.style)
      .map(([name, value]) => `${kebab(name)}: ${value}`)
      .join("; ");
    if (style) tag += ` style="${escapeRichTextHtml(style)}"`;
  }

  return tag + ">";
};

const renderElement = (element: RichTextElement, slot: string): string => {
  if (RICH_TEXT_VOID_TAGS.has(element.tag)) return openTag(element);

  let inner = "";
  for (const child of element.children ?? []) {
    if (child === RICH_TEXT_SLOT) inner += slot;
    else if (typeof child === "string") inner += escapeRichTextHtml(child);
    else inner += renderElement(child, slot);
  }

  return `${openTag(element)}${inner}</${element.tag}>`;
};

const renderText = (node: RichTextNode): string => {
  let html = escapeRichTextHtml(typeof node.text === "string" ? node.text : "");

  const { marks } = node;
  if (!marks) return html;
  for (let i = marks.length - 1; i >= 0; i--) {
    const element = richTextMarkElement(marks[i]);
    if (element) html = renderElement(element, html);
  }

  return html;
};

const renderNode = (node: RichTextNode, depth: number): string => {
  if (depth > HTML_MAX_DEPTH || typeof node !== "object") return "";
  if (node.type === "text") return renderText(node);

  let inner = "";
  if (Array.isArray(node.content)) {
    for (const child of node.content) inner += renderNode(child, depth + 1);
  }
  const element = richTextNodeElement(node);

  return element ? renderElement(element, inner) : inner;
};

/**
 * Renders a rich-text document to an HTML string, e.g. for emails or RSS.
 * Text and attribute values are escaped, URLs and styles are sanitised, and
 * nodes or marks without a known element render only their children.
 */
export const richTextToHtml = (doc: null | RichTextNode | undefined): string =>
  doc && typeof doc === "object" ? renderNode(doc, 0) : "";
