/**
 * Writes demo posts as short Markdown-like text and turns them into the Tiptap
 * documents the editor stores, so the conversations read like text, not JSON.
 *
 * Blocks are separated by a blank line:
 *   `## Heading` / `### Heading`, `- item` lists, `1. item` lists,
 *   `[ ] task` / `[x] task` lists, `> quote` (a lone `>` line starts a new
 *   paragraph inside it), fenced code blocks (after the language, an optional
 *   file name: `` ```ts pours.ts ``), `| a | b |` tables (a `|---|` line makes
 *   the rows above it headers), `---` rules,
 *   `!info text` / `!warning text` / `!success text` panels, and paragraphs
 *   (a single line break inside one becomes a hard break).
 * Inline: `**bold**`, `*italic*`, `~~strike~~`, `++underline++`,
 * `` `code` ``, `[label](https://…)` links and `@handle` mentions.
 * An image is a line of its own: `![alt text](imageKey)`, and so is a
 * YouTube video: `!youtube(videoId)`, an uploaded clip:
 * `!video[label](videoKey)` and a GIF: `!gif(gifKey)`.
 */
import { demoGif } from "./gifs";

type Node = Record<string, unknown>;

/** Resolves `@handle` to the member it mentions; unknown handles stay text. */
export type MentionResolver = (
  handle: string,
) => undefined | { id: number; label: string };

/** Resolves an image key to its `image` node attrs; unresolved images are left out. */
export type ImageResolver = (
  key: string,
) => Record<string, unknown> | undefined;

/** Resolves a video key to its `video` node attrs; unresolved videos are left out. */
export type VideoResolver = ImageResolver;

const IMAGE_LINE = /^!\[([^\]]*)\]\(([\w-]+)\)$/;
const VIDEO_LINE = /^!video\[([^\]]*)\]\(([\w-]+)\)$/;
const GIF_LINE = /^!gif\((\w+)\)$/;
const YOUTUBE_LINE = /^!youtube\(([\w-]{11})\)$/;

/** Every `![alt](key)` in a post, in order. */
export const imageRefsOf = (source: string): { alt: string; key: string }[] =>
  source.split("\n").flatMap(line => {
    const match = IMAGE_LINE.exec(line.trim());

    return match ? [{ alt: match[1] ?? "", key: match[2] ?? "" }] : [];
  });

/** Every `!video[label](key)` in a post, in order. */
export const videoRefsOf = (source: string): { key: string; label: string }[] =>
  source.split("\n").flatMap(line => {
    const match = VIDEO_LINE.exec(line.trim());

    return match ? [{ key: match[2] ?? "", label: match[1] ?? "" }] : [];
  });

const LINK = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/;
const INLINE =
  /(H~2~O|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\*\*[^*]+\*\*|~~[^~]+~~|\+\+[^+]+\+\+|\*[^*\s][^*]*\*|`[^`]+`|@[a-z][a-z0-9_]*)/g;

const marked = (text: string, type: string): Node => ({
  marks: [{ type }],
  text,
  type: "text",
});

const inline = (text: string, mention: MentionResolver): Node[] =>
  text
    .split(INLINE)
    .filter(part => part !== "")
    .flatMap((part): Node[] | Node => {
      if (part === "H~2~O")
        return [
          { type: "text", text: "H" },
          marked("2", "subscript"),
          { type: "text", text: "O" },
        ];
      const link = LINK.exec(part);
      if (link) {
        return {
          marks: [{ attrs: { href: link[2], target: "_blank" }, type: "link" }],
          text: link[1],
          type: "text",
        };
      }
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        return marked(part.slice(2, -2), "bold");
      }
      if (part.startsWith("~~") && part.endsWith("~~") && part.length > 4) {
        return marked(part.slice(2, -2), "strike");
      }
      if (part.startsWith("++") && part.endsWith("++") && part.length > 4) {
        return marked(part.slice(2, -2), "underline");
      }
      if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
        return marked(part.slice(1, -1), "code");
      }
      if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
        return marked(part.slice(1, -1), "italic");
      }
      if (part.startsWith("@")) {
        const target = mention(part.slice(1));
        if (target) return { attrs: target, type: "mention" };
      }

      return { text: part, type: "text" };
    });

const paragraph = (text: string, mention: MentionResolver): Node => {
  const content = text
    .split("\n")
    .flatMap((line, index) => [
      ...(index > 0 ? [{ type: "hardBreak" }] : []),
      ...inline(line, mention),
    ]);

  return content.length > 0
    ? { content, type: "paragraph" }
    : { type: "paragraph" };
};

const listItem = (text: string, mention: MentionResolver): Node => ({
  content: [paragraph(text, mention)],
  type: "listItem",
});

const block = (text: string, mention: MentionResolver): Node => {
  const lines = text.split("\n");
  const every = (pattern: RegExp) => lines.every(line => pattern.test(line));

  const heading = /^(#{2,3}) (.+)$/.exec(text);
  if (heading && lines.length === 1) {
    return {
      attrs: { level: heading[1]?.length ?? 2 },
      content: inline(heading[2] ?? "", mention),
      type: "heading",
    };
  }
  if (every(/^- /)) {
    return {
      content: lines.map(line => listItem(line.slice(2), mention)),
      type: "bulletList",
    };
  }
  if (every(/^\d+\. /)) {
    return {
      content: lines.map(line =>
        listItem(line.replace(/^\d+\. /, ""), mention),
      ),
      type: "orderedList",
    };
  }
  if (every(/^\[[ x]\] /)) {
    return {
      content: lines.map(line => ({
        attrs: { checked: line.startsWith("[x]") },
        content: [paragraph(line.slice(4), mention)],
        type: "taskItem",
      })),
      type: "taskList",
    };
  }
  if (every(/^> ?/)) {
    const author = lines[0]?.match(/^> \[by:([^\]]+)\]/)?.[1];
    if (author) lines[0] = lines[0].replace(/^> \[by:[^\]]+\] */, "> ");

    return {
      ...(author ? { attrs: { author } } : {}),
      content: lines
        .map(line => line.replace(/^> ?/, ""))
        .join("\n")
        .split(/\n\s*\n/)
        .map(part => paragraph(part.trim(), mention)),
      type: "blockquote",
    };
  }
  if (text === "https://github.com/aXenDeveloper/vitnode") {
    return {
      content: [
        {
          type: "text",
          text,
          marks: [
            { type: "link", attrs: { href: text, presentation: "card" } },
          ],
        },
      ],
      type: "paragraph",
    };
  }
  if (text === "---") return { type: "horizontalRule" };
  if (every(/^\|.*\|$/)) {
    const cells = (line: string) =>
      line
        .slice(1, -1)
        .split("|")
        .map(cell => cell.trim());
    const divider = lines.findIndex(line => /^\|[\s:|-]+\|$/.test(line));
    const rows = lines.filter((_, index) => index !== divider);

    return {
      content: rows.map((line, index) => ({
        content: cells(line).map(cell => ({
          content: [paragraph(cell, mention)],
          type: index < divider ? "tableHeader" : "tableCell",
        })),
        type: "tableRow",
      })),
      type: "table",
    };
  }
  const panel = /^!(info|warning|success) ([\s\S]+)$/.exec(text);
  if (panel) {
    return {
      attrs: { kind: panel[1] },
      content: [paragraph(panel[2] ?? "", mention)],
      type: "panel",
    };
  }

  return paragraph(text, mention);
};

/** A Tiptap document from Markdown-like text; see the file comment. */
export const richText = (
  source: string,
  mention: MentionResolver = () => undefined,
  image: ImageResolver = () => undefined,
  video: VideoResolver = () => undefined,
): Node => {
  const content: Node[] = [];
  const lines = source.trim().split("\n");
  let buffer: string[] = [];
  const flush = () => {
    if (buffer.length > 0) content.push(block(buffer.join("\n"), mention));
    buffer = [];
  };

  for (let index = 0; index < lines.length; index++) {
    const line = (lines[index] ?? "").trimEnd();
    const fence = /^```(\w*)(?: (\S+))?$/.exec(line.trim());
    if (fence) {
      flush();
      const code: string[] = [];
      while (++index < lines.length && lines[index]?.trim() !== "```") {
        code.push(lines[index] ?? "");
      }
      content.push({
        attrs: {
          filename: fence[2] ?? null,
          language: fence[1] === "" ? null : fence[1],
        },
        content: [{ text: code.join("\n"), type: "text" }],
        type: "codeBlock",
      });
      continue;
    }
    const youtube = YOUTUBE_LINE.exec(line.trim());
    if (youtube) {
      flush();
      content.push({
        attrs: { src: `https://www.youtube.com/watch?v=${youtube[1] ?? ""}` },
        type: "youtube",
      });
      continue;
    }
    const gif = GIF_LINE.exec(line.trim());
    if (gif) {
      flush();
      const attrs = demoGif(gif[1] ?? "");
      if (attrs) content.push({ attrs, type: "giphy" });
      continue;
    }
    const clip = VIDEO_LINE.exec(line.trim());
    if (clip) {
      flush();
      const attrs = video(clip[2] ?? "");
      if (attrs) content.push({ attrs, type: "video" });
      continue;
    }
    const picture = IMAGE_LINE.exec(line.trim());
    if (picture) {
      flush();
      const attrs = image(picture[2] ?? "");
      if (attrs) {
        content.push({
          attrs: { ...attrs, alt: picture[1] ?? "" },
          type: "image",
        });
      }
      continue;
    }
    if (line.trim() === "") flush();
    else buffer.push(line.trim());
  }
  flush();

  return { content, type: "doc" };
};
