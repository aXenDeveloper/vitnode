import type {
  RichTextDocument,
  RichTextMark,
  RichTextNode,
} from "@/content/rich-text/document";

import { sanitizeRichTextHref } from "@/content/rich-text/elements";

const MAX_HEADING_LEVEL = 4;

const HEADING = /^(#{1,6})\s+(.+?)\s*#*$/;
const FENCE = /^(```+|~~~+)\s*([\w#+.-]*)/;
const RULE = /^(?:-{3,}|\*{3,}|_{3,})$/;
const QUOTE = /^> ?/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const TASK = /^\[([ xX])\]\s+/;
const TABLE_ROW = /^\|.*\|$/;
const TABLE_DIVIDER = /^\|[\s:|-]*-[\s:|-]*\|$/;
const IMAGE = /^!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)$/;

/**
 * One alternative per inline form, tried in this order at each position:
 * escape, code, link, bold, strike, italic, bare address.
 */
const INLINE =
  /\\([\\`*_~[\]()#>|!-])|(`+)(.+?)\2(?!`)|\[([^\]]+)\]\(([^)\s]+)\)|(\*\*|__)(?=\S)(.+?)(?<=\S)\6(?!\*)|~~(?=\S)(.+?)(?<=\S)~~|(?<![\p{L}\p{N}])([*_])(?=\S)(.+?)(?<=\S)\9(?![\p{L}\p{N}])|(https?:\/\/[^\s<>]*[^\s<>.,;:!?)'"*_])/gsu;

const textNode = (text: string, marks: RichTextMark[]): RichTextNode => ({
  ...(marks.length > 0 ? { marks } : {}),
  text,
  type: "text",
});

const linkMark = (href: string): RichTextMark => ({
  attrs: { href, target: "_blank" },
  type: "link",
});

const inline = (source: string, marks: RichTextMark[] = []): RichTextNode[] => {
  const nodes: RichTextNode[] = [];
  let plain = "";
  const flush = () => {
    if (plain !== "") nodes.push(textNode(plain, marks));
    plain = "";
  };
  const nested = (text: string, mark: RichTextMark) => {
    flush();
    nodes.push(...inline(text, [...marks, mark]));
  };

  let end = 0;
  for (const match of source.matchAll(INLINE)) {
    const [raw, escaped, , code, label, target, , bold, strike, , italic, url] =
      match;
    plain += source.slice(end, match.index);
    end = match.index + raw.length;

    if (escaped !== undefined) plain += escaped;
    else if (code !== undefined) {
      flush();
      nodes.push(textNode(code.trim() || code, [...marks, { type: "code" }]));
    } else if (label !== undefined && target !== undefined) {
      const href = sanitizeRichTextHref(target);
      if (href === null) plain += label;
      else nested(label, linkMark(href));
    } else if (bold !== undefined) nested(bold, { type: "bold" });
    else if (strike !== undefined) nested(strike, { type: "strike" });
    else if (italic !== undefined) nested(italic, { type: "italic" });
    else if (url !== undefined) {
      flush();
      nodes.push(textNode(url, [...marks, linkMark(url)]));
    }
  }
  plain += source.slice(end);
  flush();

  return nodes;
};

/** Lines of one paragraph: joined with a space, or broken after two spaces or a `\`. */
const paragraph = (lines: readonly string[]): RichTextNode => {
  const content: RichTextNode[] = [];
  let pending: string[] = [];
  const flush = () => {
    const text = pending.join(" ").trim();
    if (text !== "") content.push(...inline(text));
    pending = [];
  };

  lines.forEach((line, index) => {
    const last = index === lines.length - 1;
    const hard = !last && / {2,}$|\\$/.test(line);
    pending.push((hard ? line.replace(/\\$/, "") : line).trim());
    if (hard) {
      flush();
      content.push({ type: "hardBreak" });
    }
  });
  flush();

  return content.length > 0
    ? { content, type: "paragraph" }
    : { type: "paragraph" };
};

const indentOf = (line: string): number =>
  line.length - line.trimStart().length;

interface ListItem {
  lines: string[];
  marker: string;
}

const isOrdered = (marker: string): boolean => /\d/.test(marker);

/** Reads one list from `start`; a deeper indent belongs to the item above it. */
const readItems = (
  lines: readonly string[],
  start: number,
): { items: ListItem[]; next: number } => {
  const first = ITEM.exec(lines[start] ?? "");
  const indent = first?.[1]?.length ?? 0;
  const ordered = isOrdered(first?.[2] ?? "");
  const items: ListItem[] = [];
  let index = start;

  for (; index < lines.length; index++) {
    const line = lines[index] ?? "";
    const current = items.at(-1);
    const match = ITEM.exec(line);
    if (match && (match[1]?.length ?? 0) <= indent) {
      if (isOrdered(match[2] ?? "") !== ordered) break;
      items.push({ lines: [match[3] ?? ""], marker: match[2] ?? "-" });
      continue;
    }
    if (!current) break;
    if (line.trim() === "") {
      const following = lines[index + 1] ?? "";
      const sibling = ITEM.exec(following);
      const continues =
        indentOf(following) > indent ||
        (sibling !== null && isOrdered(sibling[2] ?? "") === ordered);
      if (following.trim() === "" || !continues) break;
      current.lines.push("");
      continue;
    }
    // A line that follows a blank one has to be indented to stay in the item.
    if (indentOf(line) <= indent && current.lines.at(-1) === "") break;
    if (indentOf(line) <= indent && startsBlock(line)) break;
    current.lines.push(line.slice(Math.min(indentOf(line), indent + 2)));
  }

  return { items, next: index };
};

const list = (items: readonly ListItem[]): RichTextNode => {
  const tasks = items.every(item => TASK.test(item.lines[0] ?? ""));
  if (tasks) {
    return {
      content: items.map(item => {
        const [head = "", ...rest] = item.lines;

        return {
          attrs: { checked: TASK.exec(head)?.[1]?.toLowerCase() === "x" },
          content: orParagraph(blocks([head.replace(TASK, ""), ...rest])),
          type: "taskItem",
        };
      }),
      type: "taskList",
    };
  }

  const marker = items[0]?.marker ?? "-";
  const first = Number.parseInt(marker, 10);
  const startAt = first > 1 ? { attrs: { start: first } } : {};

  return {
    ...(isOrdered(marker) ? startAt : {}),
    content: items.map(item => ({
      content: orParagraph(blocks(item.lines)),
      type: "listItem",
    })),
    type: isOrdered(marker) ? "orderedList" : "bulletList",
  };
};

const table = (rows: readonly string[]): RichTextNode => {
  const divider = rows.findIndex(row => TABLE_DIVIDER.test(row));
  const cells = (row: string) =>
    row
      .slice(1, -1)
      .split(/(?<!\\)\|/)
      .map(cell => cell.trim());

  return {
    content: rows
      .map((row, index) => ({ index, row }))
      .filter(({ index }) => index !== divider)
      .map(({ index, row }) => ({
        content: cells(row).map(cell => ({
          content: [paragraph([cell])],
          type: index < divider ? "tableHeader" : "tableCell",
        })),
        type: "tableRow",
      })),
    type: "table",
  };
};

/** Whether a line opens a block of its own, and so ends a paragraph above it. */
const startsBlock = (line: string): boolean => {
  const trimmed = line.trim();

  return (
    HEADING.test(trimmed) ||
    FENCE.test(trimmed) ||
    RULE.test(trimmed) ||
    QUOTE.test(trimmed) ||
    TABLE_ROW.test(trimmed) ||
    IMAGE.test(trimmed) ||
    ITEM.test(line)
  );
};

/** List items, quotes and the document itself hold at least one block. */
const orParagraph = (content: RichTextNode[]): RichTextNode[] =>
  content.length > 0 ? content : [{ type: "paragraph" }];

const blocks = (lines: readonly string[]): RichTextNode[] => {
  const nodes: RichTextNode[] = [];
  /** Takes lines while `test` holds, from `from`. */
  const take = (from: number, test: (line: string) => boolean) => {
    let to = from;
    while (to < lines.length && test((lines[to] ?? "").trim())) to++;

    return lines.slice(from, to).map(line => line.trim());
  };

  for (let index = 0; index < lines.length;) {
    const line = lines[index] ?? "";
    const trimmed = line.trim();
    const heading = HEADING.exec(trimmed);
    const fence = FENCE.exec(trimmed);
    const image = IMAGE.exec(trimmed);

    if (trimmed === "") index++;
    else if (fence) {
      const indent = indentOf(line);
      const code: string[] = [];
      index++;
      while (
        index < lines.length &&
        !(lines[index] ?? "").trim().startsWith(fence[1] ?? "```")
      ) {
        const current = lines[index++] ?? "";
        code.push(current.slice(Math.min(indentOf(current), indent)));
      }
      index++;
      const text = code.join("\n");
      nodes.push({
        attrs: { language: fence[2] || null },
        ...(text === "" ? {} : { content: [{ text, type: "text" }] }),
        type: "codeBlock",
      });
    } else if (heading) {
      nodes.push({
        attrs: {
          level: Math.min(heading[1]?.length ?? 1, MAX_HEADING_LEVEL),
        },
        content: inline(heading[2] ?? ""),
        type: "heading",
      });
      index++;
    } else if (RULE.test(trimmed)) {
      nodes.push({ type: "horizontalRule" });
      index++;
    } else if (image) {
      nodes.push({
        attrs: { alt: image[1] ?? "", src: image[2] ?? "" },
        type: "image",
      });
      index++;
    } else if (QUOTE.test(trimmed)) {
      const quoted = take(index, text => QUOTE.test(text));
      nodes.push({
        content: orParagraph(
          blocks(quoted.map(text => text.replace(QUOTE, ""))),
        ),
        type: "blockquote",
      });
      index += quoted.length;
    } else if (TABLE_ROW.test(trimmed)) {
      const rows = take(index, text => TABLE_ROW.test(text));
      nodes.push(table(rows));
      index += rows.length;
    } else if (ITEM.test(line)) {
      const { items, next } = readItems(lines, index);
      nodes.push(list(items));
      index = next;
    } else {
      const text = [line];
      index++;
      while (
        index < lines.length &&
        (lines[index] ?? "").trim() !== "" &&
        !startsBlock(lines[index] ?? "")
      ) {
        text.push(lines[index++] ?? "");
      }
      nodes.push(paragraph(text));
    }
  }

  return nodes;
};

/**
 * Turns Markdown into the document the editor stores: headings, lists, task
 * lists, quotes, code blocks, tables, rules, images with an `https` address,
 * bold, italic, strikethrough, inline code and links. HTML stays text.
 */
export const markdownToRichText = (markdown: string): RichTextDocument => {
  const lines = markdown.replace(/\r\n?/g, "\n").trim().split("\n");

  return { content: orParagraph(blocks(lines)), type: "doc" };
};
