import type { Extensions } from "@tiptap/react";

import { Audio } from "@tiptap/extension-audio";
import { gitHubEmojis } from "@tiptap/extension-emoji";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { TableKit } from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import { Color, FontSize, TextStyle } from "@tiptap/extension-text-style";
import { Typography } from "@tiptap/extension-typography";
import { Youtube } from "@tiptap/extension-youtube";
import { Placeholder } from "@tiptap/extensions";
import { Extension } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";

import type { EditorEmojiSection } from "@/components/editor-provider";

import type { EditorUploadRuntime } from "./uploads/runtime";

import { EditorAttachment } from "./attachment/attachment";
import { EditorCodeBlock } from "./code-block/code-block";
import { customEmojiToTipTap } from "./emoji/custom-emoji";
import { emojiSuggestion } from "./emoji/emoji-suggestion";
import { LazyEmoji } from "./emoji/lazy-emoji";
import { EditorGiphy } from "./giphy/giphy-node";
import { EditorImage } from "./image/image";
import { createEditorMention } from "./mention/mention";
import { Panel } from "./panel";
import { QuickAsk } from "./quick-ask/extension";
import { QuoteAttribution } from "./quote-attribution";
import { EditorSpoiler } from "./spoiler/spoiler";
import { SubmitFormShortcut } from "./submit-form-shortcut";
import { TrailingParagraph } from "./trailing-paragraph";
import {
  Abbreviation,
  ParagraphRhythm,
  Subscript,
  Superscript,
} from "./typography-tools";
import { EditorUploads } from "./uploads/extension";
import { EditorVideo } from "./video/video";

export const SUPPORTED_HEADINGS_LEVELS = [1, 2, 3, 4, 5, 6] as const;

const mentionsOff = () => false;

export const createTipTapExtensions = ({
  customEmojis,
  getMentionsEnabled = mentionsOff,
  getUploadRuntime = () => null,
  placeholder,
  undoRedo = true,
}: {
  customEmojis?: EditorEmojiSection[];
  /** Whether typing `@` opens the member popup right now. Off by default. */
  getMentionsEnabled?: () => boolean;
  getUploadRuntime?: () => EditorUploadRuntime | null;
  placeholder?: string;
  undoRedo?: boolean;
} = {}): Extensions => [
  StarterKit.configure({
    codeBlock: false,
    ...(undoRedo ? {} : { undoRedo: false }),
    orderedList: {
      HTMLAttributes: {
        class: "list-decimal",
      },
    },
    bulletList: {
      HTMLAttributes: {
        class: "list-disc",
      },
    },
    heading: {
      levels: [...SUPPORTED_HEADINGS_LEVELS],
    },
    dropcursor: {
      class: "tiptap-dropcursor",
      color: "var(--color-primary)",
      width: 2,
    },
    trailingNode: false,
  }),
  TrailingParagraph,
  TextAlign.configure({
    types: ["heading", "paragraph", "image", "video", "giphy"],
  }),
  TextStyle,
  Color,
  FontSize,
  Typography,
  Subscript,
  Superscript,
  Abbreviation,
  ParagraphRhythm,
  Placeholder.configure({
    // An empty code block has a header, which the text would cover.
    placeholder: ({ node }) =>
      node.type.name === EditorCodeBlock.name ? "" : (placeholder ?? ""),
  }),
  Audio.configure({
    HTMLAttributes: {
      class: "tiptap-audio",
    },
  }),
  Extension.create({
    name: "linkPresentation",
    addGlobalAttributes: () => [
      {
        types: ["link"],
        attributes: {
          presentation: {
            default: null,
            parseHTML: el => el.getAttribute("data-presentation"),
            renderHTML: attrs =>
              attrs.presentation === "card" || attrs.presentation === "embed"
                ? { "data-presentation": attrs.presentation }
                : {},
          },
        },
      },
    ],
  }),
  // Pasting a YouTube link embeds it. Readers get the sandboxed
  // youtube-nocookie iframe the server renders from the video id.
  Youtube.configure({
    HTMLAttributes: { class: "tiptap-youtube" },
    nocookie: true,
    rel: 0,
  }),
  LazyEmoji.configure({
    emojis: [...gitHubEmojis, ...customEmojiToTipTap(customEmojis)],
    suggestion: emojiSuggestion,
  }),
  TableKit.configure({
    table: {
      renderWrapper: true,
      resizable: true,
    },
  }),
  createEditorMention({ isEnabled: getMentionsEnabled }),
  EditorImage,
  EditorAttachment,
  EditorVideo,
  EditorGiphy,
  EditorUploads.configure({ getRuntime: getUploadRuntime }),
  EditorCodeBlock,
  TaskList,
  TaskItem.configure({ nested: true }),
  Panel,
  EditorSpoiler,
  QuoteAttribution,
  QuickAsk,
  SubmitFormShortcut,
];
