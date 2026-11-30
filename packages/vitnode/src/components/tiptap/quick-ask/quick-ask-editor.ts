import type { Node as PMNode, Slice } from "@tiptap/pm/model";
import type { Editor, JSONContent } from "@tiptap/react";

import type { QuickAskRange } from "./use-quick-ask-session";

export const QUICK_ASK_CLIENT_LIMITS = {
  context: 1_500,
  selection: 8_000,
} as const;

export interface QuickAskSnapshot {
  after: string;
  before: string;
  from: number;
  selection: string;
  to: number;
}

export const takeQuickAskSnapshot = (editor: Editor): QuickAskSnapshot => {
  const { doc, selection } = editor.state;
  const { from, to } = selection;
  const before = doc.textBetween(0, from, "\n", " ");
  const after = doc.textBetween(to, doc.content.size, "\n", " ");

  return {
    after: after.slice(0, QUICK_ASK_CLIENT_LIMITS.context),
    before: before.slice(-QUICK_ASK_CLIENT_LIMITS.context),
    from,
    selection: doc
      .textBetween(from, to, "\n", " ")
      .slice(0, QUICK_ASK_CLIENT_LIMITS.selection),
    to,
  };
};

export const isQuickAskStale = (
  editor: Editor,
  snapshot: Pick<QuickAskSnapshot, "from" | "selection" | "to">,
): boolean => {
  const { doc } = editor.state;
  if (snapshot.to < snapshot.from || snapshot.to > doc.content.size) {
    return true;
  }

  return (
    doc.textBetween(snapshot.from, snapshot.to, "\n", " ") !==
    snapshot.selection
  );
};

const paragraphOf = (text: string): JSONContent => ({
  content: text
    .split("\n")
    .flatMap((line, index): JSONContent[] => [
      ...(index > 0 ? [{ type: "hardBreak" }] : []),
      ...(line ? [{ text: line, type: "text" }] : []),
    ]),
  type: "paragraph",
});

const LIST_ITEM = /^\s*(?:[-*•]|\d+[.)])\s+/;
const TABLE_SEPARATOR = /^\|?\s*:?-{3,}/;

const tableCells = (row: string) =>
  row
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map(cell => cell.trim());

/**
 * Turns a model answer into editor nodes without ever parsing it as HTML.
 * Paragraphs are separated by blank lines (single line breaks become hard
 * breaks); an answer whose every line starts with `- ` (or `1.`) becomes a
 * list, and a Markdown table (with `tables: true`) becomes a table. Cell and
 * item text stays plain text.
 */
export const quickAskTextToNodes = (
  text: string,
  { tables = false }: { tables?: boolean } = {},
): JSONContent[] => {
  const normalized = text.replace(/\r\n?/g, "\n").trim();
  const lines = normalized.split("\n").filter(line => line.trim());

  if (
    tables &&
    lines.length >= 2 &&
    lines[0].trim().startsWith("|") &&
    TABLE_SEPARATOR.test(lines[1].trim())
  ) {
    const [head, , ...body] = lines;
    const width = tableCells(head).length;
    const row = (cells: string[], type: "tableCell" | "tableHeader") => ({
      content: Array.from({ length: width }, (_, index) => ({
        content: [paragraphOf(cells[index] ?? "")],
        type,
      })),
      type: "tableRow",
    });

    return [
      {
        content: [
          row(tableCells(head), "tableHeader"),
          ...body.map(line => row(tableCells(line), "tableCell")),
        ],
        type: "table",
      },
    ];
  }

  if (lines.length > 0 && lines.every(line => LIST_ITEM.test(line))) {
    return [
      {
        content: lines.map(line => ({
          content: [paragraphOf(line.replace(LIST_ITEM, ""))],
          type: "listItem",
        })),
        type: /^\s*\d/.test(lines[0]) ? "orderedList" : "bulletList",
      },
    ];
  }

  return normalized
    .split(/\n{2,}/)
    .map(paragraph => paragraph.trim())
    .filter(Boolean)
    .map(paragraphOf);
};

export const applyQuickAskResult = (
  editor: Editor,
  {
    from,
    mode,
    text,
    to,
  }: { from: number; mode: "below" | "replace"; text: string; to: number },
): boolean => {
  const nodes = quickAskTextToNodes(text, {
    tables: Boolean(editor.schema.nodes.table),
  });
  if (nodes.length === 0) return false;

  if (mode === "replace") {
    const content =
      nodes.length === 1 && nodes[0].type === "paragraph"
        ? (nodes[0].content ?? [])
        : nodes;

    return editor.chain().focus().insertContentAt({ from, to }, content).run();
  }

  const $to = editor.state.doc.resolve(to);
  const position = $to.depth > 0 ? $to.after(1) : to;

  return editor.chain().focus().insertContentAt(position, nodes).run();
};

/**
 * Both versions of the region an applied answer changed, so either can be put
 * back without touching the rest of the document. The region covers the
 * request's range and every changed position; `inset` is how far the range
 * sits inside the original region.
 */
export interface QuickAskVersions {
  inset: { end: number; start: number };
  original: Slice;
  result: Slice;
  /** The region in the document right after the answer was applied. */
  resultRange: QuickAskRange;
}

export const diffQuickAskVersions = (
  before: PMNode,
  after: PMNode,
  range: QuickAskRange,
): QuickAskVersions => {
  const start = before.content.findDiffStart(after.content) ?? range.from;
  const end = before.content.findDiffEnd(after.content) ?? {
    a: range.to,
    b: range.to,
  };
  // In repetitive content the diff's end can land before its start.
  const overlap = Math.max(0, start - Math.min(end.a, end.b));
  const from = Math.min(start, range.from);
  const toBefore = Math.max(end.a + overlap, range.to);
  const toAfter = toBefore + (end.b - end.a);

  return {
    inset: { end: toBefore - range.to, start: range.from - from },
    original: before.slice(from, toBefore),
    result: after.slice(from, toAfter),
    resultRange: { from, to: toAfter },
  };
};

/**
 * Swaps `region` for `next` only while it still holds `expected`. Returns the
 * new region, or `null` when an edit since (a collaborator's) changed it.
 */
export const replaceQuickAskRegion = (
  editor: Editor,
  region: QuickAskRange,
  expected: Slice,
  next: Slice,
): null | QuickAskRange => {
  const { state, view } = editor;
  const size = state.doc.content.size;
  if (region.from < 0 || region.to < region.from || region.to > size) {
    return null;
  }
  if (!state.doc.slice(region.from, region.to).eq(expected)) return null;
  const tr = state.tr.replace(region.from, region.to, next);
  view.dispatch(tr);

  return { from: region.from, to: tr.doc.content.size - (size - region.to) };
};
