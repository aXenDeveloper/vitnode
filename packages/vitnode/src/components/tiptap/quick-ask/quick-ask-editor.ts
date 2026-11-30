import type { Editor, JSONContent } from "@tiptap/react";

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
  if (snapshot.to > doc.content.size) return true;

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
