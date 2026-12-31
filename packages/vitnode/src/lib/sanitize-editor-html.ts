import {
  youtubeEmbedUrl,
  youtubeStartOf,
  youtubeVideoIdOf,
} from "@vitnode/api/content/rich-text/youtube";
import sanitizeHtml from "sanitize-html";

const EDITOR_CLASSES = [
  "list-disc",
  "list-decimal",
  "tableWrapper",
  "tiptap-attachment",
  "tiptap-attachment-meta",
  "tiptap-attachment-name",
  "tiptap-audio",
  "tiptap-giphy",
  "tiptap-image",
  "tiptap-panel",
  "tiptap-spoiler",
];

const CSS_LENGTH = /^\d+(?:\.\d+)?(?:px|em|rem|%)$/;
const CSS_COLOR = /^(?:#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i;

// The two embed addresses the editor's YouTube node renders. A playlist
// (`/embed/videoseries`) has no video id to rebuild the address from.
const YOUTUBE_EMBED =
  /^https:\/\/www\.youtube(?:-nocookie)?\.com\/embed\/(?!videoseries)/;

/** The embed rebuilt from the video id, so the stored `src` is never framed. */
const youtubeIframeAttributes = (src: string): sanitizeHtml.Attributes => {
  const videoId = YOUTUBE_EMBED.test(src) ? youtubeVideoIdOf(src) : null;
  if (videoId === null) return {};

  return {
    allow:
      "accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen",
    allowfullscreen: "",
    loading: "lazy",
    // YouTube refuses to play an embed that sends no referrer.
    referrerpolicy: "strict-origin-when-cross-origin",
    sandbox:
      "allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox",
    src: youtubeEmbedUrl(videoId, { start: youtubeStartOf(src) }),
    title: "YouTube video",
  };
};

const EDITOR_HTML_OPTIONS: sanitizeHtml.IOptions = {
  allowedAttributes: {
    "*": [
      "class",
      "data-align",
      "data-checked",
      "data-kind",
      "data-name",
      "data-panel",
      "data-type",
      "data-wrap",
      "style",
    ],
    a: ["data-file-id", "data-size", "href", "rel", "target", "type"],
    abbr: ["title"],
    audio: ["controls", "preload", "src"],
    blockquote: [
      "data-quote-author",
      "data-quote-avatar",
      "data-quote-source",
      "data-quote-date",
    ],
    col: ["span", "width"],
    div: ["data-youtube-video"],
    iframe: [
      "allow",
      "allowfullscreen",
      "loading",
      "referrerpolicy",
      "sandbox",
      "src",
      "title",
    ],
    img: [
      "align",
      "alt",
      "data-file-id",
      "decoding",
      "draggable",
      "height",
      "loading",
      "src",
      "width",
    ],
    input: ["checked", "disabled", "type"],
    source: ["media", "srcset"],
    td: ["colspan", "colwidth", "rowspan"],
    th: ["colspan", "colwidth", "rowspan"],
  },
  allowedClasses: { "*": EDITOR_CLASSES },
  allowedIframeHostnames: ["www.youtube-nocookie.com"],
  allowedSchemes: ["http", "https", "mailto"],
  allowedStyles: {
    "*": {
      color: [CSS_COLOR],
      "font-size": [CSS_LENGTH],
      "text-align": [/^(?:left|right|center|justify)$/],
    },
    p: {
      "line-height": [/^(1\.25|1\.5|2)$/],
      "margin-inline-start": [/^[2468]em$/],
    },
    figure: {
      width: [/^\d{1,3}%$/],
    },
  },
  allowedTags: [
    "a",
    "audio",
    "blockquote",
    "br",
    "code",
    "col",
    "colgroup",
    "details",
    "div",
    "em",
    "figure",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "hr",
    "iframe",
    "img",
    "input",
    "label",
    "li",
    "ol",
    "p",
    "picture",
    "pre",
    "s",
    "source",
    "span",
    "strong",
    "summary",
    "sub",
    "sup",
    "abbr",
    "table",
    "tbody",
    "td",
    "th",
    "thead",
    "tr",
    "u",
    "ul",
  ],
  exclusiveFilter: frame =>
    (frame.tag === "input" && frame.attribs.type !== "checkbox") ||
    (frame.tag === "iframe" && !frame.attribs.src),
  selfClosing: [...sanitizeHtml.defaults.selfClosing, "source"],
  transformTags: {
    a: (tagName, attribs) => ({
      attribs:
        attribs.target === "_blank"
          ? { ...attribs, rel: "noopener noreferrer nofollow" }
          : attribs,
      tagName,
    }),
    iframe: (tagName, attribs) => ({
      attribs: youtubeIframeAttributes(attribs.src ?? ""),
      tagName,
    }),
    input: (tagName, attribs) => ({
      attribs: { ...attribs, disabled: "" },
      tagName,
    }),
  },
};

export const sanitizeEditorHtml = (html: string): string =>
  sanitizeHtml(html, EDITOR_HTML_OPTIONS);
