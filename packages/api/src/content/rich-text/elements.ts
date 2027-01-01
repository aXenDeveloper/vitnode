import {
  EDITOR_IMAGE_MAX_ALT_LENGTH,
  editorAttachmentKindOf,
  editorAttachmentMeta,
  isEditorImageWrap,
  isEditorVideoMimeType,
  normalizeEditorImageWidth,
} from "../../lib/shared/editor-uploads";
import {
  imagePlaceholderColor,
  imageSrcSet,
  type ImageVariant,
} from "../../lib/shared/images";
import {
  RICH_TEXT_SPAN_LIMITS,
  type RichTextAttrs,
  type RichTextMark,
  type RichTextNode,
} from "./document";
import { giphyMediaUrlOf } from "./giphy";
import { richTextMentionHref, richTextMentionOf } from "./mentions";
import { richTextToPlainText } from "./plain-text";
import { RICH_TEXT_SPOILER_NODE } from "./spoiler";
import { youtubeEmbedUrl, youtubeStartOf, youtubeVideoIdOf } from "./youtube";

export const RICH_TEXT_SLOT = 0;

export type RichTextElementAttrValue = boolean | number | string;

export interface RichTextElement {
  attrs?: Record<string, RichTextElementAttrValue>;
  children?: RichTextElementChild[];
  style?: Record<string, string>;
  tag: string;
}

export type RichTextElementChild =
  | RichTextElement
  | string
  | typeof RICH_TEXT_SLOT;

export const RICH_TEXT_VOID_TAGS: ReadonlySet<string> = new Set([
  "audio",
  "br",
  "col",
  "hr",
  "img",
  "input",
  "source",
]);

const SAFE_PROTOCOLS: ReadonlySet<string> = new Set([
  "http:",
  "https:",
  "mailto:",
  "tel:",
]);

// oxlint-disable-next-line no-control-regex
const IGNORED_IN_SCHEME = /[\u0000- \u007F-\u009F]/g;

export const sanitizeRichTextHref = (value: unknown): null | string => {
  if (typeof value !== "string") return null;

  const href = value.trim();
  if (href === "") return null;

  const compact = href.replace(IGNORED_IN_SCHEME, "");
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(compact)?.[1];
  if (scheme === undefined) {
    return href;
  }

  return SAFE_PROTOCOLS.has(`${scheme.toLowerCase()}:`) ? href : null;
};

export const sanitizeRichTextSrc = (value: unknown): null | string => {
  const href = sanitizeRichTextHref(value);
  if (href === null) return null;

  return /^(?:mailto|tel):/i.test(href) ? null : href;
};

const CSS_COLOR =
  /^(?:#[0-9a-f]{3,8}|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\([\d\s.,%/+a-z-]*\)|[a-z]{3,32})$/i;

const CSS_FONT_SIZE = /^\d{1,3}(?:\.\d{1,3})?(?:px|em|rem|%|pt)$/;

const TEXT_ALIGNS: ReadonlySet<string> = new Set([
  "center",
  "end",
  "justify",
  "left",
  "right",
  "start",
]);

export const sanitizeRichTextColor = (value: unknown): null | string =>
  typeof value === "string" && CSS_COLOR.test(value.trim())
    ? value.trim()
    : null;

export const sanitizeRichTextFontSize = (value: unknown): null | string =>
  typeof value === "string" && CSS_FONT_SIZE.test(value.trim())
    ? value.trim()
    : null;

export const sanitizeRichTextAlign = (value: unknown): null | string =>
  typeof value === "string" && TEXT_ALIGNS.has(value) ? value : null;

const PANEL_KINDS: ReadonlySet<string> = new Set([
  "error",
  "info",
  "success",
  "warning",
]);

const CODE_LANGUAGE = /^[a-z0-9][\w#+.-]{0,31}$/i;

export const sanitizeRichTextCodeLanguage = (value: unknown): null | string =>
  typeof value === "string" && CODE_LANGUAGE.test(value) ? value : null;

/** Longest file name shown above a code block; the rest is cut. */
export const RICH_TEXT_CODE_FILENAME_MAX_LENGTH = 120;

export const sanitizeRichTextCodeFilename = (value: unknown): null | string =>
  typeof value === "string"
    ? value.trim().slice(0, RICH_TEXT_CODE_FILENAME_MAX_LENGTH) || null
    : null;

const HEADING_LEVELS: ReadonlySet<number> = new Set([1, 2, 3, 4, 5, 6]);

export const positiveInteger = (value: unknown): null | number =>
  typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : null;

const alignStyle = (
  attrs: RichTextAttrs | undefined,
): Record<string, string> | undefined => {
  const align = sanitizeRichTextAlign(attrs?.textAlign);

  const style: Record<string, string> = {};
  if (align !== null) style.textAlign = align;
  const indent = attrs?.indent;
  if (typeof indent === "number" && [1, 2, 3, 4].includes(indent)) {
    style.marginInlineStart = `${indent * 2}em`;
  }
  const spacing = attrs?.lineHeight;
  if (typeof spacing === "string" && ["1.25", "1.5", "2"].includes(spacing)) {
    style.lineHeight = spacing;
  }

  return Object.keys(style).length ? style : undefined;
};

const withStyle = (
  element: RichTextElement,
  style: Record<string, string> | undefined,
): RichTextElement => (style ? { ...element, style } : element);

const MAX_TABLE_COLUMNS = 1000;

const clampedSpan = (value: unknown, max: number): null | number => {
  const span = positiveInteger(value);

  return span === null ? null : Math.min(span, max);
};

const cellElement = (tag: "td" | "th", node: RichTextNode): RichTextElement => {
  const attrs: Record<string, RichTextElementAttrValue> = {};
  const colspan = clampedSpan(
    node.attrs?.colspan,
    RICH_TEXT_SPAN_LIMITS.colspan,
  );
  const rowspan = clampedSpan(
    node.attrs?.rowspan,
    RICH_TEXT_SPAN_LIMITS.rowspan,
  );
  if (colspan !== null && colspan > 1) attrs.colspan = colspan;
  if (rowspan !== null && rowspan > 1) attrs.rowspan = rowspan;

  return { attrs, children: [RICH_TEXT_SLOT], tag };
};

const columnWidths = (table: RichTextNode): (null | number)[] => {
  const firstRow = table.content?.[0];
  const widths: (null | number)[] = [];

  for (const cell of firstRow?.content ?? []) {
    const colspan =
      clampedSpan(cell.attrs?.colspan, RICH_TEXT_SPAN_LIMITS.colspan) ?? 1;
    const colwidth = Array.isArray(cell.attrs?.colwidth)
      ? cell.attrs.colwidth
      : [];

    for (let index = 0; index < colspan; index += 1) {
      if (widths.length >= MAX_TABLE_COLUMNS) return widths;
      widths.push(positiveInteger(colwidth[index]));
    }
  }

  return widths;
};

const tableElement = (node: RichTextNode): RichTextElement => {
  const widths = columnWidths(node);
  const sized = widths.some(width => width !== null);

  return {
    attrs: { class: "tableWrapper" },
    children: [
      {
        children: [
          ...(sized
            ? [
                {
                  children: widths.map((width): RichTextElement =>
                    width === null
                      ? { tag: "col" }
                      : { style: { width: `${width}px` }, tag: "col" },
                  ),
                  tag: "colgroup",
                },
              ]
            : []),
          { children: [RICH_TEXT_SLOT], tag: "tbody" },
        ],
        tag: "table",
      },
    ],
    tag: "div",
  };
};

const taskItemElement = (node: RichTextNode): RichTextElement => {
  const checked = node.attrs?.checked === true;
  const label = richTextToPlainText({ content: node.content, type: "doc" })
    .replace(/\s+/g, " ")
    .slice(0, 200);

  return {
    attrs: {
      "data-checked": checked ? "true" : "false",
      "data-type": "taskItem",
    },
    children: [
      {
        children: [
          {
            attrs: {
              ...(label === "" ? {} : { "aria-label": label }),
              checked,
              disabled: true,
              type: "checkbox",
            },
            tag: "input",
          },
          { tag: "span" },
        ],
        tag: "label",
      },
      { children: [RICH_TEXT_SLOT], tag: "div" },
    ],
    tag: "li",
  };
};

const emojiElement = (node: RichTextNode): RichTextElement => {
  const name = typeof node.attrs?.name === "string" ? node.attrs.name : "";
  const glyph = typeof node.attrs?.emoji === "string" ? node.attrs.emoji : "";
  const src = sanitizeRichTextSrc(node.attrs?.src);
  const attrs = {
    "data-type": "emoji",
    ...(name === "" ? {} : { "data-name": name }),
  };

  if (glyph !== "") return { attrs, children: [glyph], tag: "span" };

  if (src !== null) {
    return {
      attrs,
      children: [
        {
          attrs: { alt: `:${name}:`, draggable: "false", loading: "lazy", src },
          tag: "img",
        },
      ],
      tag: "span",
    };
  }

  return { attrs, children: [name === "" ? "" : `:${name}:`], tag: "span" };
};

const fileIdAttr = (
  node: RichTextNode,
): Record<string, RichTextElementAttrValue> => {
  const fileId = positiveInteger(node.attrs?.fileId);

  return fileId === null ? {} : { "data-file-id": fileId };
};

const MAX_IMAGE_VARIANTS = 8;

/**
 * The smaller copies of a rich-text image, as the read path attached them
 * from its file record (`attrs.variants`), each source sanitised like `src`.
 * Browser-safe.
 */
export const richTextImageVariantsOf = (
  attrs: RichTextAttrs | undefined,
): ImageVariant[] =>
  Array.isArray(attrs?.variants)
    ? attrs.variants.slice(0, MAX_IMAGE_VARIANTS).flatMap(item => {
        if (typeof item !== "object" || item === null) return [];
        const { src, width } = item as Record<string, unknown>;
        const safe = sanitizeRichTextSrc(src);
        const pixels = positiveInteger(width);

        return safe === null || pixels === null
          ? []
          : [{ src: safe, width: pixels }];
      })
    : [];

/** The prose column an image fills at 100% width, for `sizes`. */
const IMAGE_COLUMN_REM = 48;

/**
 * The `sizes` of a rich-text image shown at `width` percent of the column:
 * the share of a 48rem column on wide screens, of the viewport below it.
 */
export const richTextImageSizes = (width: null | number): string => {
  const share = (width ?? 100) / 100;

  return `(min-width: ${IMAGE_COLUMN_REM}rem) ${Math.round(IMAGE_COLUMN_REM * share * 100) / 100}rem, ${Math.round(share * 100)}vw`;
};

const imageElement = (node: RichTextNode): null | RichTextElement => {
  const src = sanitizeRichTextSrc(node.attrs?.src);
  if (src === null) return null;

  const alt =
    typeof node.attrs?.alt === "string"
      ? node.attrs.alt.slice(0, EDITOR_IMAGE_MAX_ALT_LENGTH)
      : "";
  const width = normalizeEditorImageWidth(node.attrs?.width);
  const wrap = isEditorImageWrap(node.attrs?.wrap) ? node.attrs.wrap : "none";
  const naturalWidth = positiveInteger(node.attrs?.naturalWidth);
  const naturalHeight = positiveInteger(node.attrs?.naturalHeight);
  const srcset = imageSrcSet(richTextImageVariantsOf(node.attrs), {
    src,
    width: naturalWidth,
  });
  const placeholder = imagePlaceholderColor(node.attrs?.placeholder);

  const align = sanitizeRichTextAlign(node.attrs?.textAlign);
  const style = {
    ...(align === null ? {} : { textAlign: align }),
    ...(width === null ? {} : { width: `${width}%` }),
  };

  return withStyle(
    {
      attrs: {
        class: "tiptap-image",
        "data-wrap": wrap,
        ...(align === null ? {} : { "data-align": align }),
      },
      children: [
        {
          attrs: {
            alt,
            decoding: "async",
            loading: "lazy",
            src,
            ...(srcset === null
              ? {}
              : { sizes: richTextImageSizes(width), srcset }),
            ...fileIdAttr(node),
            ...(naturalWidth !== null && naturalHeight !== null
              ? { height: naturalHeight, width: naturalWidth }
              : {}),
          },
          ...(placeholder === null
            ? {}
            : { style: { backgroundColor: placeholder } }),
          tag: "img",
        },
      ],
      tag: "figure",
    },
    Object.keys(style).length === 0 ? undefined : style,
  );
};

const videoElement = (node: RichTextNode): null | RichTextElement => {
  const src = sanitizeRichTextSrc(node.attrs?.src);
  if (src === null) return null;

  const mimeType = isEditorVideoMimeType(node.attrs?.mimeType)
    ? node.attrs.mimeType
    : null;
  const width = normalizeEditorImageWidth(node.attrs?.width);
  const align = sanitizeRichTextAlign(node.attrs?.textAlign);
  const name = typeof node.attrs?.name === "string" ? node.attrs.name : "";
  const naturalWidth = positiveInteger(node.attrs?.naturalWidth);
  const naturalHeight = positiveInteger(node.attrs?.naturalHeight);
  const style = {
    ...(align === null ? {} : { textAlign: align }),
    ...(width === null ? {} : { width: `${width}%` }),
  };

  return withStyle(
    {
      attrs: {
        class: "tiptap-video",
        ...(align === null ? {} : { "data-align": align }),
      },
      children: [
        {
          attrs: {
            ...(name === "" ? {} : { "aria-label": name }),
            controls: true,
            playsinline: true,
            preload: "metadata",
            src,
            ...fileIdAttr(node),
            ...(mimeType === null ? {} : { "data-mime-type": mimeType }),
            // Reserves the player's ratio before the metadata loads.
            ...(naturalWidth !== null && naturalHeight !== null
              ? { height: naturalHeight, width: naturalWidth }
              : {}),
          },
          tag: "video",
        },
      ],
      tag: "figure",
    },
    Object.keys(style).length === 0 ? undefined : style,
  );
};

const attachmentElement = (node: RichTextNode): null | RichTextElement => {
  // Stripped by the server for a reader who may not download it: say only
  // that there is one.
  if (node.attrs?.restricted === true) {
    return {
      attrs: { class: "tiptap-attachment", "data-restricted": "true" },
      children: [
        {
          attrs: { class: "tiptap-attachment-name" },
          children: ["An attachment is available."],
          tag: "span",
        },
        {
          attrs: { class: "tiptap-attachment-meta" },
          children: ["You do not have permission to download it."],
          tag: "span",
        },
      ],
      tag: "span",
    };
  }

  const href = sanitizeRichTextSrc(node.attrs?.src);
  if (href === null) return null;

  const name = typeof node.attrs?.name === "string" ? node.attrs.name : "";
  const size = positiveInteger(node.attrs?.size);
  const mimeType =
    typeof node.attrs?.mimeType === "string" ? node.attrs.mimeType : null;

  return {
    attrs: {
      class: "tiptap-attachment",
      "data-kind": editorAttachmentKindOf(mimeType) ?? "file",
      href,
      rel: "noopener noreferrer nofollow",
      target: "_blank",
      ...fileIdAttr(node),
      ...(size === null ? {} : { "data-size": size }),
      ...(mimeType === null ? {} : { type: mimeType }),
    },
    children: [
      {
        attrs: { class: "tiptap-attachment-name" },
        children: [name],
        tag: "span",
      },
      {
        attrs: { class: "tiptap-attachment-meta" },
        children: [editorAttachmentMeta({ name, size })],
        tag: "span",
      },
    ],
    tag: "a",
  };
};

const mentionElement = (node: RichTextNode): null | RichTextElement => {
  const mention = richTextMentionOf(node);
  if (!mention) return null;

  const attrs: Record<string, RichTextElementAttrValue> = {
    class: "mention",
    "data-id": mention.id,
    "data-label": mention.label,
    "data-type": "mention",
  };

  if (mention.nameCode === null) {
    return { attrs, children: [`@${mention.label}`], tag: "span" };
  }

  return {
    attrs: {
      ...attrs,
      "data-name-code": mention.nameCode,
      href: richTextMentionHref(mention.nameCode),
    },
    children: [`@${mention.label}`],
    tag: "a",
  };
};

export const richTextNodeElement = (
  node: RichTextNode,
): null | RichTextElement => {
  switch (node.type) {
    case "attachment":
      return attachmentElement(node);
    case "audio": {
      const src = sanitizeRichTextSrc(node.attrs?.src);
      if (src === null) return null;

      return {
        attrs: {
          class: "tiptap-audio",
          controls: true,
          preload: "metadata",
          src,
        },
        tag: "audio",
      };
    }
    case "blockquote": {
      const by = node.attrs?.author;
      if (typeof by !== "string" || !by.trim()) {
        return { children: [RICH_TEXT_SLOT], tag: "blockquote" };
      }
      const author = by.trim().slice(0, 120);
      const avatar = sanitizeRichTextSrc(node.attrs?.avatar);
      const photo =
        avatar &&
        avatar.length <= 1024 &&
        /^(?:https:\/\/|\/(?![\\/]))/.test(avatar)
          ? avatar
          : null;
      const source = node.attrs?.source;
      const href =
        typeof source === "string" &&
        /^\/(?!\/)/.test(source) &&
        source.length <= 1024 &&
        !/[\\\s]/.test(source) &&
        !source.includes(String.fromCharCode(0))
          ? source
          : null;
      const date = node.attrs?.quotedAt;
      const stamp =
        typeof date === "string" && /^\d{4}-\d{2}-\d{2}T/.test(date)
          ? date.slice(0, 10)
          : "";
      const label = stamp ? `${author} · ${stamp}` : author;

      return {
        attrs: {
          "data-quote-author": author,
          ...(photo ? { "data-quote-avatar": photo } : {}),
          ...(href ? { "data-quote-source": href } : {}),
          ...(stamp ? { "data-quote-date": date as string } : {}),
        },
        children: [
          ...(photo
            ? [
                {
                  attrs: {
                    alt: "",
                    class: "tiptap-quote-avatar",
                    height: 24,
                    loading: "lazy",
                    referrerpolicy: "no-referrer",
                    src: photo,
                    width: 24,
                  },
                  tag: "img",
                },
              ]
            : []),
          href
            ? { tag: "a", attrs: { href }, children: [label] }
            : { tag: "cite", children: [label] },
          RICH_TEXT_SLOT,
        ],
        tag: "blockquote",
      };
    }
    case "bulletList":
      return {
        attrs: { class: "list-disc" },
        children: [RICH_TEXT_SLOT],
        tag: "ul",
      };
    case "codeBlock": {
      const language = sanitizeRichTextCodeLanguage(node.attrs?.language);
      const filename = sanitizeRichTextCodeFilename(node.attrs?.filename);

      return {
        attrs: {
          ...(filename === null ? {} : { "data-filename": filename }),
          ...(node.attrs?.lineNumbers === false
            ? { "data-line-numbers": "false" }
            : {}),
        },
        children: [
          {
            attrs: language === null ? {} : { class: `language-${language}` },
            children: [RICH_TEXT_SLOT],
            tag: "code",
          },
        ],
        tag: "pre",
      };
    }
    case "doc":
      return null;
    case "emoji":
      return emojiElement(node);
    case "giphy":
      return giphyElement(node);
    case "hardBreak":
      return { tag: "br" };
    case "heading": {
      const level = node.attrs?.level;
      const tag =
        typeof level === "number" && HEADING_LEVELS.has(level)
          ? `h${level}`
          : "h2";

      return withStyle(
        { children: [RICH_TEXT_SLOT], tag },
        alignStyle(node.attrs),
      );
    }
    case "horizontalRule":
      return { tag: "hr" };
    case "image":
      return imageElement(node);
    case "listItem":
      return { children: [RICH_TEXT_SLOT], tag: "li" };
    case "mention":
      return mentionElement(node);
    case "orderedList": {
      const start = positiveInteger(node.attrs?.start);

      return {
        attrs: {
          class: "list-decimal",
          ...(start !== null && start !== 1 ? { start } : {}),
        },
        children: [RICH_TEXT_SLOT],
        tag: "ol",
      };
    }
    case "panel": {
      const kind = node.attrs?.kind;

      return {
        attrs: {
          class: "tiptap-panel",
          "data-panel":
            typeof kind === "string" && PANEL_KINDS.has(kind) ? kind : "info",
        },
        children: [RICH_TEXT_SLOT],
        tag: "div",
      };
    }
    case "paragraph":
      return withStyle(
        { children: [RICH_TEXT_SLOT], tag: "p" },
        alignStyle(node.attrs),
      );
    case RICH_TEXT_SPOILER_NODE:
      return {
        attrs: { class: "tiptap-spoiler" },
        children: [
          { children: ["Spoiler"], tag: "summary" },
          { children: [RICH_TEXT_SLOT], tag: "div" },
        ],
        tag: "details",
      };
    case "table":
      return tableElement(node);
    case "tableCell":
      return cellElement("td", node);
    case "tableHeader":
      return cellElement("th", node);
    case "tableRow":
      return { children: [RICH_TEXT_SLOT], tag: "tr" };
    case "taskItem":
      return taskItemElement(node);
    case "taskList":
      return {
        attrs: { "data-type": "taskList" },
        children: [RICH_TEXT_SLOT],
        tag: "ul",
      };
    case "video":
      return videoElement(node);
    case "youtube":
      return youtubeElement(node);
    default:
      return null;
  }
};

/**
 * A YouTube embed, rebuilt from the video id alone: the stored `src` is never
 * rendered, so a document cannot frame any other page. Privacy-enhanced
 * (youtube-nocookie.com), lazy and sandboxed.
 */
const youtubeElement = (node: RichTextNode): null | RichTextElement => {
  const videoId = youtubeVideoIdOf(node.attrs?.src);
  if (videoId === null) return null;

  return {
    attrs: {
      class: "tiptap-youtube",
      "data-youtube-video": "",
      "data-youtube-video-id": videoId,
    },
    children: [
      {
        attrs: {
          allow:
            "accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen",
          allowfullscreen: true,
          loading: "lazy",
          // YouTube refuses to play an embed that sends no referrer.
          referrerpolicy: "strict-origin-when-cross-origin",
          sandbox:
            "allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox",
          src: youtubeEmbedUrl(videoId, {
            start:
              positiveInteger(node.attrs?.start) ??
              youtubeStartOf(node.attrs?.src),
          }),
          title: "YouTube video",
        },
        tag: "iframe",
      },
    ],
    tag: "div",
  };
};

/** What a renderer needs to show a GIF, already checked. */
export interface RichTextGiphy {
  alt: string;
  height: null | number;
  src: string;
  /** Its first frame, for readers who prefer reduced motion. */
  still: null | string;
  width: null | number;
}

/**
 * The GIF of a `giphy` node, or `null` when its address isn't on GIPHY's
 * media servers. Browser-safe.
 */
export const richTextGiphyOf = (
  attrs: Record<string, unknown> | undefined,
): null | RichTextGiphy => {
  const src = giphyMediaUrlOf(attrs?.src);
  if (src === null) return null;

  const width = positiveInteger(attrs?.width);
  const height = positiveInteger(attrs?.height);
  const hasSize = width !== null && height !== null;

  return {
    alt:
      typeof attrs?.alt === "string"
        ? attrs.alt.slice(0, EDITOR_IMAGE_MAX_ALT_LENGTH)
        : "",
    height: hasSize ? height : null,
    src,
    still: giphyMediaUrlOf(attrs?.still),
    width: hasSize ? width : null,
  };
};

/**
 * A GIF loaded straight from GIPHY's servers. Readers who prefer reduced
 * motion get its still frame, when the document has one.
 */
const giphyElement = (node: RichTextNode): null | RichTextElement => {
  const gif = richTextGiphyOf(node.attrs);
  if (gif === null) return null;

  const { alt, height, src, still, width } = gif;
  const align = sanitizeRichTextAlign(node.attrs?.textAlign);

  return withStyle(
    {
      attrs: {
        class: "tiptap-giphy",
        ...(align === null ? {} : { "data-align": align }),
      },
      children: [
        {
          children: [
            ...(still === null
              ? []
              : [
                  {
                    attrs: {
                      media: "(prefers-reduced-motion: reduce)",
                      srcset: still,
                    },
                    tag: "source",
                  },
                ]),
            {
              attrs: {
                alt,
                decoding: "async",
                loading: "lazy",
                src,
                ...(width === null || height === null ? {} : { height, width }),
              },
              tag: "img",
            },
          ],
          tag: "picture",
        },
      ],
      tag: "figure",
    },
    alignStyle(node.attrs),
  );
};

const SIMPLE_MARKS: Readonly<Record<string, string>> = {
  bold: "strong",
  code: "code",
  italic: "em",
  strike: "s",
  subscript: "sub",
  superscript: "sup",
  underline: "u",
};

export const richTextMarkElement = (
  mark: RichTextMark,
): null | RichTextElement => {
  if (Object.hasOwn(SIMPLE_MARKS, mark.type)) {
    return { children: [RICH_TEXT_SLOT], tag: SIMPLE_MARKS[mark.type] };
  }

  if (mark.type === "link") {
    const href = sanitizeRichTextHref(mark.attrs?.href);
    if (href === null) return null;

    const target = mark.attrs?.target;

    return {
      attrs:
        typeof target === "string" && target !== ""
          ? { href, rel: "noopener noreferrer nofollow", target: "_blank" }
          : { href },
      children: [RICH_TEXT_SLOT],
      tag: "a",
    };
  }

  if (mark.type === "abbreviation") {
    const title = mark.attrs?.title;
    if (typeof title !== "string" || !title.trim()) return null;

    return {
      attrs: { title: title.trim().slice(0, 240) },
      children: [RICH_TEXT_SLOT],
      tag: "abbr",
    };
  }

  if (mark.type === "textStyle") {
    const color = sanitizeRichTextColor(mark.attrs?.color);
    const fontSize = sanitizeRichTextFontSize(mark.attrs?.fontSize);
    if (color === null && fontSize === null) return null;

    return {
      children: [RICH_TEXT_SLOT],
      style: {
        ...(color === null ? {} : { color }),
        ...(fontSize === null ? {} : { fontSize }),
      },
      tag: "span",
    };
  }

  return null;
};
