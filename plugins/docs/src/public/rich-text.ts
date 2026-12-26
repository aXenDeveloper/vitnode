import type {
  RichTextDocument,
  RichTextNode,
} from "@vitnode/api/content/rich-text";

import {
  richTextToPlainText,
  sanitizeRichTextHref,
  sanitizeRichTextSrc,
} from "@vitnode/api/content/rich-text";

export const headingLevel = (node: RichTextNode) => {
  const level = Number(node.attrs?.level);
  return Number.isInteger(level) && level > 1 && level <= 6 ? level : 2;
};

export const isTabGroup = (node: RichTextNode) =>
  node.type === "blockquote" &&
  node.content?.[0]?.type === "heading" &&
  headingLevel(node.content[0]) === 3;

/** Headings share stable fragment IDs across the reader, link picker and search. */
export const docsOutline = (body: RichTextDocument) => {
  const ids = new Map<RichTextNode, string>();
  const used = new Set<string>();
  const headings: { depth: number; title: string; url: string }[] = [];
  const visit = (node: RichTextNode) => {
    if (node.type === "spoiler" || isTabGroup(node)) return;
    if (node.type === "heading") {
      const title = richTextToPlainText(node);
      if (!title) return;
      const base =
        title
          .toLowerCase()
          .normalize("NFKD")
          .replace(/\p{Mark}/gu, "")
          .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
          .replace(/^-|-$/g, "") || "section";
      let id = `doc-${base}`;
      for (let i = 2; used.has(id); i++) id = `doc-${base}-${i}`;
      used.add(id);
      ids.set(node, id);
      headings.push({ depth: headingLevel(node), title, url: `#${id}` });
      return;
    }
    node.content?.forEach(visit);
  };
  visit(body);
  return { headings, ids };
};

export const docsHeadings = (body: RichTextDocument) =>
  docsOutline(body).headings;

const escapeMarkdown = (text: string) => text.replace(/[\\`*_[\]<>#]/g, "\\$&");

const linkTarget = (url: string) =>
  url.replace(/[\s()<>\\]/g, char => `%${char.charCodeAt(0).toString(16)}`);

const fence = (text: string, minimum: number) => {
  const widths = text.match(/`+/g) ?? [];
  return "`".repeat(
    widths.reduce((length, part) => Math.max(length, part.length + 1), minimum),
  );
};

/** Plain Markdown only. Never compile or evaluate editor input as MDX. */
export const richTextMarkdown = (node: RichTextNode): string => {
  const children = node.content ?? [];
  switch (node.type) {
    case "spoiler":
      return "";
    case "text": {
      const raw = node.text ?? "";
      let text = escapeMarkdown(raw);
      for (const mark of node.marks ?? []) {
        const href =
          mark.type === "link" && sanitizeRichTextHref(mark.attrs?.href);
        if (href) text = `[${text}](${linkTarget(href)})`;
        if (mark.type === "bold") text = `**${text}**`;
        if (mark.type === "italic") text = `*${text}*`;
        if (mark.type === "strike") text = `~~${text}~~`;
        if (mark.type === "code") {
          const ticks = fence(raw, 1);
          text = `${ticks}${raw}${ticks}`;
        }
      }
      return text;
    }
    case "codeBlock": {
      const code = children.map(child => child.text ?? "").join("");
      const language = String(node.attrs?.language ?? "").replace(
        /[^\w+-]/g,
        "",
      );
      const ticks = fence(code, 3);
      return `${ticks}${language}\n${code}\n${ticks}`;
    }
    case "horizontalRule":
      return "---";
    case "hardBreak":
      return "  \n";
    case "image": {
      const src = sanitizeRichTextSrc(node.attrs?.src);
      return src
        ? `![${escapeMarkdown(String(node.attrs?.alt ?? ""))}](${linkTarget(src)})`
        : "";
    }
    case "bulletList":
    case "orderedList":
      return children
        .map((item, i) => {
          const prefix = node.type === "orderedList" ? `${i + 1}. ` : "- ";
          return (
            prefix +
            richTextMarkdown(item).replaceAll(
              "\n",
              "\n" + " ".repeat(prefix.length),
            )
          );
        })
        .join("\n");
    case "heading":
      return `${"#".repeat(headingLevel(node))} ${children.map(richTextMarkdown).join("")}`;
    case "blockquote":
      return children.map(richTextMarkdown).join("\n\n").replace(/^/gm, "> ");
    case "tableRow":
      return `| ${children.map(child => richTextMarkdown(child).replaceAll("|", "\\|").replaceAll("\n", " ")).join(" | ")} |`;
    case "table": {
      const rows = children.map(richTextMarkdown);
      if (!rows.length) return "";
      rows.splice(
        1,
        0,
        "|" + " --- |".repeat(children[0].content?.length ?? 0),
      );
      return rows.join("\n");
    }
    case "paragraph":
      return children.map(richTextMarkdown).join("");
    default:
      return children.length
        ? children.map(richTextMarkdown).join("\n\n")
        : escapeMarkdown(richTextToPlainText(node, { spoilers: "omit" }));
  }
};
