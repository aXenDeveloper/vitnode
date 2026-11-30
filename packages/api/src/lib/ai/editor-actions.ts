import { z } from "zod";

import { manifest } from "@/manifest";

import { defineAiAction } from "./action";
import { languageName } from "./language-name";
import { aiActionRef } from "./registry";

export const QUICK_ASK_LIMITS = {
  context: 1_500,
  instruction: 500,
  selection: 8_000,
} as const;

export const QUICK_ASK_OPERATIONS = [
  "shorten",
  "correct",
  "simplify",
  "tone",
  "rewrite",
  "summarize",
  "key_points",
  "list",
  "table",
] as const;

/** Quick Ask modes: `custom` follows an instruction; the others work from the text around the caret. */
export const QUICK_ASK_MODES = [
  "continue",
  "custom",
  "summarize",
  "brainstorm",
  "outline",
] as const;
export const QUICK_ASK_TONES = [
  "confident",
  "formal",
  "friendly",
  "neutral",
] as const;

const PLAIN_TEXT_RULES = [
  "Answer with plain text only: no Markdown, no HTML, no quotes, no notes.",
  "Separate paragraphs with one blank line.",
];

// The editor turns these two shapes into real list and table nodes; it never
// parses the answer as HTML or any other Markdown.
const LIST_RULES = [
  'Answer with a list only: one item per line, each line starting with "- ".',
  "No other Markdown, no HTML, no heading, no notes.",
];

const TABLE_RULES = [
  'Answer with a Markdown table only: a header row, a separator row, then one row per line, cells separated by "|".',
  "No other Markdown, no HTML, no notes.",
];

type OutputShape = "list" | "plain" | "table";

const outputRules = (shape: OutputShape) =>
  shape === "list"
    ? LIST_RULES
    : shape === "table"
      ? TABLE_RULES
      : PLAIN_TEXT_RULES;

const contextBlock = (input: { after: string; before: string }) =>
  [
    input.before
      ? `Text before (context only, do not repeat):\n${input.before}`
      : "",
    input.after
      ? `Text after (context only, do not repeat):\n${input.after}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

const OPERATION_INSTRUCTIONS: Record<
  (typeof QUICK_ASK_OPERATIONS)[number],
  string
> = {
  correct:
    "Correct spelling, grammar and punctuation. Change nothing else - keep the wording, meaning and style.",
  shorten: "Make the text shorter and tighter while keeping its meaning.",
  simplify:
    "Rewrite the text in simpler words and shorter sentences, for a broad audience.",
  tone: "Rewrite the text in the requested tone, keeping its meaning.",
  rewrite:
    "Rewrite the text with fresh wording, keeping its meaning and roughly its length.",
  summarize: "Summarize the text in one or two sentences.",
  key_points: "List the key points of the text.",
  list: "Turn the text into a list, one idea per item.",
  table:
    "Turn the text into a table with a header row and two or three columns.",
};

const OPERATION_SHAPES: Partial<
  Record<(typeof QUICK_ASK_OPERATIONS)[number], OutputShape>
> = { key_points: "list", list: "list", table: "table" };

const MODE_INSTRUCTIONS: Record<(typeof QUICK_ASK_MODES)[number], string> = {
  brainstorm: "Suggest five ideas that build on the text so far.",
  continue:
    "Continue the text naturally from where the context before ends, in the same style. Write one or two paragraphs.",
  custom:
    "Do what the request asks with the selected text, and answer with the text to put into the document.",
  outline:
    "Draft an outline for the next section of the text: one short heading per item.",
  summarize: "Summarize the text so far in two sentences.",
};

const MODE_SHAPES: Partial<
  Record<(typeof QUICK_ASK_MODES)[number], OutputShape>
> = { brainstorm: "list", outline: "list" };

const ownDraft = () => true;

export const editorRewriteAiAction = defineAiAction({
  authorize: ownDraft,
  buildPrompt: (input, { instructions }) => ({
    prompt: [contextBlock(input), `Text to rewrite:\n${input.selection}`]
      .filter(Boolean)
      .join("\n\n"),
    system: [
      "You edit a passage of text inside a content editor.",
      OPERATION_INSTRUCTIONS[input.operation],
      ...(input.operation === "tone" && input.tone
        ? [`Tone: ${input.tone}.`]
        : []),
      `Write in ${languageName(input.locale)}.`,
      "Answer with the rewritten passage only.",
      ...outputRules(OPERATION_SHAPES[input.operation] ?? "plain"),
      ...(instructions ? [instructions] : []),
    ].join("\n"),
  }),
  defaults: {
    maxInputCharacters:
      QUICK_ASK_LIMITS.selection + 2 * QUICK_ASK_LIMITS.context,
    maxOutputTokens: 2_000,
    timeoutMs: 60_000,
  },
  description: "ai_actions.@vitnode/core.editor_rewrite.description",
  icon: "wand-sparkles",
  id: "editor.selection.rewrite",
  title: "ai_actions.@vitnode/core.editor_rewrite.title",
  inputSchema: z.object({
    after: z.string().max(QUICK_ASK_LIMITS.context),
    before: z.string().max(QUICK_ASK_LIMITS.context),
    locale: z.string().min(2).max(16),
    operation: z.enum(QUICK_ASK_OPERATIONS),
    selection: z.string().trim().min(1).max(QUICK_ASK_LIMITS.selection),
    tone: z.enum(QUICK_ASK_TONES).optional(),
  }),
  output: "text",
  outputSchema: z.string().min(1).max(40_000),
  parseText: text => text.trim(),
  permission: { defaultGranted: false, key: "editor.assist" },
  promptVersion: 2,
  requiredCapabilities: ["text"],
});

export const editorQuickAskAiAction = defineAiAction({
  authorize: ownDraft,
  buildPrompt: (input, { instructions }) => ({
    prompt: [
      contextBlock(input),
      input.selection ? `Selected text:\n${input.selection}` : "",
      input.mode === "custom" ? `Request: ${input.instruction ?? ""}` : "",
    ]
      .filter(Boolean)
      .join("\n\n"),
    system: [
      "You help a writer inside a content editor.",
      MODE_INSTRUCTIONS[input.mode],
      `Write in ${languageName(input.locale)}.`,
      "Never claim facts you cannot know; never invent quotes, statistics or sources.",
      ...outputRules(MODE_SHAPES[input.mode] ?? "plain"),
      ...(instructions ? [instructions] : []),
    ].join("\n"),
  }),
  defaults: {
    maxInputCharacters:
      QUICK_ASK_LIMITS.selection +
      2 * QUICK_ASK_LIMITS.context +
      QUICK_ASK_LIMITS.instruction,
    maxOutputTokens: 1_500,
    timeoutMs: 60_000,
  },
  description: "ai_actions.@vitnode/core.editor_quick_ask.description",
  icon: "message-square-text",
  id: "editor.quick-ask",
  title: "ai_actions.@vitnode/core.editor_quick_ask.title",
  inputSchema: z
    .object({
      after: z.string().max(QUICK_ASK_LIMITS.context),
      before: z.string().max(QUICK_ASK_LIMITS.context),
      instruction: z
        .string()
        .trim()
        .max(QUICK_ASK_LIMITS.instruction)
        .optional(),
      locale: z.string().min(2).max(16),
      mode: z.enum(QUICK_ASK_MODES),
      selection: z.string().max(QUICK_ASK_LIMITS.selection),
    })
    .refine(
      input =>
        input.mode === "custom"
          ? (input.instruction ?? "").length > 0
          : input.before.trim().length > 0 || input.selection.trim().length > 0,
      "A custom request needs an instruction; the other modes need some text.",
    ),
  output: "text",
  outputSchema: z.string().min(1).max(40_000),
  parseText: text => text.trim(),
  permission: { defaultGranted: false, key: "editor.assist" },
  promptVersion: 2,
  requiredCapabilities: ["text"],
});

export const EDITOR_REWRITE_AI_ACTION = aiActionRef(
  manifest.id,
  editorRewriteAiAction,
);
export const EDITOR_QUICK_ASK_AI_ACTION = aiActionRef(
  manifest.id,
  editorQuickAskAiAction,
);
