import type { Editor } from "@tiptap/react";

import {
  ArrowsClockwiseIcon,
  ArrowsInLineVerticalIcon,
  BriefcaseIcon,
  LightbulbIcon,
  ListIcon,
  ListNumbersIcon,
  MagnifyingGlassPlusIcon,
  PencilLineIcon,
  ScrollIcon,
  SmileyIcon,
  TableIcon,
  TextAlignLeftIcon,
  TreeStructureIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import type { AiAssistScope } from "@/lib/ai/stream-client";

import { aiErrorCodeOf } from "@/lib/ai/assist-client";
import { streamAiAction } from "@/lib/ai/stream-client";

import type { QuickAskRange } from "./use-quick-ask-session";

import { QUICK_ASK_CLIENT_LIMITS } from "./quick-ask-editor";

export const QUICK_ASK_REWRITE_ACTION =
  "@vitnode/core:editor.selection.rewrite";
export const QUICK_ASK_ACTION = "@vitnode/core:editor.quick-ask";

type RewriteInput =
  | { operation: "tone"; tone: "formal" | "friendly" }
  | {
      operation:
        | "correct"
        | "key_points"
        | "list"
        | "rewrite"
        | "shorten"
        | "summarize"
        | "table";
    };

type AskMode = "brainstorm" | "continue" | "outline" | "summarize";

export type QuickAskOperationId =
  | "brainstorm"
  | "concise"
  | "continue"
  | "friendly"
  | "key_points"
  | "list"
  | "outline"
  | "professional"
  | "proofread"
  | "rewrite"
  | "summarize"
  | "summary"
  | "table";

export interface QuickAskOperation {
  icon: React.ReactNode;
  id: QuickAskOperationId;
  /** English search aliases, like the block commands' keywords. */
  keywords: string;
  request:
    | (RewriteInput & { kind: "rewrite" })
    | { kind: "ask"; mode: AskMode };
}

const operation = (
  id: QuickAskOperationId,
  icon: React.ReactNode,
  keywords: string,
  request: QuickAskOperation["request"],
): QuickAskOperation => ({ icon, id, keywords, request });

export const QUICK_ASK_OPERATIONS = {
  proofread: operation(
    "proofread",
    <MagnifyingGlassPlusIcon aria-hidden weight="duotone" />,
    "fix grammar spelling correct typos",
    { kind: "rewrite", operation: "correct" },
  ),
  rewrite: operation(
    "rewrite",
    <ArrowsClockwiseIcon aria-hidden weight="duotone" />,
    "rephrase reword paraphrase",
    { kind: "rewrite", operation: "rewrite" },
  ),
  concise: operation(
    "concise",
    <ArrowsInLineVerticalIcon aria-hidden weight="duotone" />,
    "shorter shorten trim brief",
    { kind: "rewrite", operation: "shorten" },
  ),
  friendly: operation(
    "friendly",
    <SmileyIcon aria-hidden weight="duotone" />,
    "tone casual warm",
    {
      kind: "rewrite",
      operation: "tone",
      tone: "friendly",
    },
  ),
  professional: operation(
    "professional",
    <BriefcaseIcon aria-hidden weight="duotone" />,
    "tone formal business",
    { kind: "rewrite", operation: "tone", tone: "formal" },
  ),
  summary: operation(
    "summary",
    <TextAlignLeftIcon aria-hidden weight="duotone" />,
    "summarize tldr",
    {
      kind: "rewrite",
      operation: "summarize",
    },
  ),
  key_points: operation(
    "key_points",
    <ListIcon aria-hidden weight="duotone" />,
    "bullets highlights takeaways",
    { kind: "rewrite", operation: "key_points" },
  ),
  list: operation(
    "list",
    <ListNumbersIcon aria-hidden weight="duotone" />,
    "bullets items",
    {
      kind: "rewrite",
      operation: "list",
    },
  ),
  table: operation(
    "table",
    <TableIcon aria-hidden weight="duotone" />,
    "grid columns rows",
    {
      kind: "rewrite",
      operation: "table",
    },
  ),
  continue: operation(
    "continue",
    <PencilLineIcon aria-hidden weight="duotone" />,
    "write more next autocomplete",
    { kind: "ask", mode: "continue" },
  ),
  brainstorm: operation(
    "brainstorm",
    <LightbulbIcon aria-hidden weight="duotone" />,
    "ideas suggestions",
    {
      kind: "ask",
      mode: "brainstorm",
    },
  ),
  summarize: operation(
    "summarize",
    <ScrollIcon aria-hidden weight="duotone" />,
    "summary tldr recap",
    {
      kind: "ask",
      mode: "summarize",
    },
  ),
  outline: operation(
    "outline",
    <TreeStructureIcon aria-hidden weight="duotone" />,
    "structure plan sections",
    {
      kind: "ask",
      mode: "outline",
    },
  ),
} satisfies Record<QuickAskOperationId, QuickAskOperation>;

const ops = QUICK_ASK_OPERATIONS;

/** With a selection: the tiles, then the grouped list. */
export const SELECTION_TILES = [ops.proofread, ops.rewrite];
export const SELECTION_GROUPS = [
  { id: "edit", operations: [ops.proofread, ops.rewrite, ops.concise] },
  { id: "tone", operations: [ops.friendly, ops.professional] },
  {
    id: "transform",
    operations: [ops.summary, ops.key_points, ops.list, ops.table],
  },
] as const;

/** At the caret: the tiles, then the list (followed by the block commands). */
export const CARET_TILES = [ops.continue, ops.brainstorm];
export const CARET_GROUPS = [
  {
    id: "write",
    operations: [ops.continue, ops.brainstorm, ops.summarize, ops.outline],
  },
] as const;

/** What to run: a listed operation, or a free-text request. */
export type QuickAskRequest =
  | { instruction: string; kind: "custom" }
  | { kind: "operation"; operation: QuickAskOperation };

export const isQuickAskRequestAllowed = (
  request: QuickAskRequest,
  available: { ask: boolean; rewrite: boolean },
) =>
  request.kind === "custom" || request.operation.request.kind === "ask"
    ? available.ask
    : available.rewrite;

const contextOf = (editor: Editor, { from, to }: QuickAskRange) => {
  const { doc } = editor.state;

  return {
    after: doc
      .textBetween(to, doc.content.size, "\n", " ")
      .slice(0, QUICK_ASK_CLIENT_LIMITS.context),
    before: doc
      .textBetween(0, from, "\n", " ")
      .slice(-QUICK_ASK_CLIENT_LIMITS.context),
    selection: doc.textBetween(from, to, "\n", " "),
  };
};

export const quickAskCall = (
  request: QuickAskRequest,
  context: ReturnType<typeof contextOf> & { locale: string },
) => {
  if (request.kind === "custom") {
    return {
      action: QUICK_ASK_ACTION,
      input: {
        ...context,
        instruction: request.instruction.slice(0, 500),
        mode: "custom",
      },
    };
  }
  const { request: spec } = request.operation;
  if (spec.kind === "ask") {
    return { action: QUICK_ASK_ACTION, input: { ...context, mode: spec.mode } };
  }
  const { kind: _kind, ...rewrite } = spec;

  return {
    action: QUICK_ASK_REWRITE_ACTION,
    input: { ...context, ...rewrite },
  };
};

export type QuickAskRunPhase =
  | { kind: "error"; message: string }
  | { kind: "idle" }
  | { kind: "streaming"; request: QuickAskRequest };

/**
 * Streams one Quick Ask request for the session's range. Resolves with the
 * answer, its run id and the selection text it was written for, or `null`
 * when it was stopped, failed, or the selection is over the size limit
 * (`phase` then holds the translated error).
 */
export const useQuickAskRun = ({
  editor,
  locale,
  range,
  scope,
}: {
  editor: Editor;
  locale: string;
  range: () => QuickAskRange;
  scope: AiAssistScope;
}) => {
  const tError = useTranslations("core.global.ai_assist.error");
  const [phase, setPhase] = React.useState<QuickAskRunPhase>({ kind: "idle" });
  const abortRef = React.useRef<AbortController | null>(null);
  const lastRef = React.useRef<null | QuickAskRequest>(null);

  React.useEffect(() => () => abortRef.current?.abort(), []);

  const reset = React.useCallback(() => {
    abortRef.current?.abort();
    setPhase({ kind: "idle" });
  }, []);

  const stop = React.useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const fail = React.useCallback((message: string) => {
    setPhase({ kind: "error", message });
  }, []);

  const run = async (
    request: QuickAskRequest,
  ): Promise<null | { runId: number; selection: string; text: string }> => {
    lastRef.current = request;
    abortRef.current?.abort();
    const context = contextOf(editor, range());
    // The answer replaces the whole range, so the model must see all of it.
    if (context.selection.length > QUICK_ASK_CLIENT_LIMITS.selection) {
      fail(tError("AI_INPUT_TOO_LARGE"));

      return null;
    }
    const abort = new AbortController();
    abortRef.current = abort;
    setPhase({ kind: "streaming", request });
    let text = "";
    try {
      const summary = await streamAiAction({
        ...quickAskCall(request, { ...context, locale }),
        onDelta: delta => {
          text += delta;
        },
        scope,
        signal: abort.signal,
      });
      setPhase({ kind: "idle" });
      const answer = text.trim();

      return answer
        ? { runId: summary.runId, selection: context.selection, text: answer }
        : null;
    } catch (error) {
      setPhase(
        abort.signal.aborted
          ? { kind: "idle" }
          : { kind: "error", message: tError(aiErrorCodeOf(error)) },
      );

      return null;
    }
  };

  const retry = async () =>
    lastRef.current ? await run(lastRef.current) : null;

  return { fail, phase, reset, retry, run, stop };
};
