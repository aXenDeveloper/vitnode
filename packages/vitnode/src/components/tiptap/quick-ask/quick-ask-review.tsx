import type { Editor } from "@tiptap/react";

import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { AiAssistScope } from "@/lib/ai/stream-client";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ArrowUUpLeftIcon } from "@/icons/arrow-u-up-left";
import { ArrowsClockwiseIcon } from "@/icons/arrows-clockwise";
import { CheckIcon } from "@/icons/check";
import { SquareIcon } from "@/icons/square";
import { sendAiFeedback } from "@/lib/ai/assist-client";

import type { QuickAskRequest, useQuickAskRun } from "./quick-ask-actions";
import type { QuickAskVersions } from "./quick-ask-editor";
import type {
  QuickAskRange,
  QuickAskSessionApi,
} from "./use-quick-ask-session";

import { setQuickAskHighlight } from "./extension";
import {
  applyQuickAskResult,
  diffQuickAskVersions,
  isQuickAskStale,
  replaceQuickAskRegion,
} from "./quick-ask-editor";

interface Applied {
  runId: number;
  /** Which version the document shows right now. */
  showing: "original" | "result";
  versions: QuickAskVersions;
}

/**
 * Writes an answer straight into the document and keeps both versions until
 * the writer is done: Original ⇄ Rewritten, Retry, Undo, Done. Only the
 * changed region is swapped, so edits elsewhere (a collaborator's) survive;
 * once the region itself was edited, the review ends and keeps the document.
 */
export const useQuickAskReview = ({
  editor,
  quickAsk,
  runner,
  scope,
}: {
  editor: Editor;
  quickAsk: QuickAskSessionApi;
  runner: Pick<ReturnType<typeof useQuickAskRun>, "fail" | "retry" | "run">;
  scope: AiAssistScope;
}) => {
  const t = useTranslations("core.global.ai_assist.quick_ask");
  const [applied, setApplied] = React.useState<Applied | null>(null);

  const reset = React.useCallback(() => {
    setApplied(null);
  }, []);

  const highlight = (
    range: null | QuickAskRange,
    look: "flash" | "plain" | "pulse" = "plain",
  ) => {
    setQuickAskHighlight(
      editor,
      range && range.to > range.from
        ? { ...range, flash: look === "flash", pulse: look === "pulse" }
        : null,
    );
  };

  const changedMeanwhile = () => {
    setApplied(null);
    highlight(null);
    runner.fail(t("changed"));
  };

  /** Puts `target` in place of the shown version; `false` if its region changed. */
  const show = (
    { showing, versions }: Applied,
    target: Applied["showing"],
  ): boolean => {
    const { inset } = versions;
    const range = quickAsk.range();
    // The session range is the request's range while the original shows.
    const region =
      showing === "result"
        ? range
        : { from: range.from - inset.start, to: range.to + inset.end };
    const next = replaceQuickAskRegion(
      editor,
      region,
      versions[showing],
      versions[target],
    );
    if (!next) {
      changedMeanwhile();

      return false;
    }
    const nextRange =
      target === "result"
        ? next
        : { from: next.from + inset.start, to: next.to - inset.end };
    quickAsk.setRange(nextRange);
    quickAsk.reposition();
    // Flash what just swapped in, so the change is visible.
    highlight(nextRange, "flash");

    return true;
  };

  const commit = ({
    runId,
    selection,
    text,
  }: {
    runId: number;
    selection: string;
    text: string;
  }) => {
    const range = { ...quickAsk.range() };
    if (isQuickAskStale(editor, { ...range, selection })) {
      changedMeanwhile();

      return;
    }
    const before = editor.state.doc;
    if (!applyQuickAskResult(editor, { ...range, mode: "replace", text })) {
      highlight(null);

      return;
    }
    const versions = diffQuickAskVersions(before, editor.state.doc, range);
    quickAsk.setRange(versions.resultRange);
    quickAsk.reposition();
    highlight(versions.resultRange, "flash");
    setApplied({ runId, showing: "result", versions });
  };

  const settle = async (answer: ReturnType<typeof runner.run>) => {
    highlight(quickAsk.range(), "pulse");
    const result = await answer;
    if (result) commit(result);
    else highlight(null);
  };

  const feedback = (accepted: boolean) => {
    if (applied) void sendAiFeedback({ accepted, runId: applied.runId, scope });
  };

  return {
    applied,
    /** Keep what the document shows now. */
    done: () => {
      feedback(applied?.showing === "result");
      highlight(null);
      quickAsk.close();
      editor.commands.focus();
    },
    reset,
    swap: (target: Applied["showing"]) => {
      if (!applied || applied.showing === target) return;
      if (show(applied, target)) setApplied({ ...applied, showing: target });
    },
    tryAgain: async () => {
      if (applied) {
        feedback(false);
        if (applied.showing === "result" && !show(applied, "original")) return;
      }
      setApplied(null);
      await settle(runner.retry());
    },
    undo: () => {
      feedback(false);
      if (applied?.showing === "result" && !show(applied, "original")) return;
      highlight(null);
      quickAsk.close({ restoreFocus: true });
    },
    write: async (request: QuickAskRequest) => {
      await settle(runner.run(request));
    },
  };
};

export type QuickAskReview = ReturnType<typeof useQuickAskReview>;

export const QuickAskStreamingRow = ({
  label,
  onStop,
}: {
  label: string;
  onStop: () => void;
}) => {
  const t = useTranslations("core.global.ai_assist.quick_ask");

  return (
    <div className="flex items-center gap-3 ps-2" role="status">
      <Spinner className="text-primary size-4" />
      <span className="max-w-64 truncate text-sm">{label}</span>
      <Button
        aria-label={t("stop")}
        onClick={onStop}
        size="icon-sm"
        type="button"
        variant="ghost"
      >
        <SquareIcon aria-hidden="true" />
      </Button>
    </div>
  );
};

export const QuickAskReviewBar = ({
  review,
  selection,
}: {
  review: QuickAskReview;
  selection: boolean;
}) => {
  const t = useTranslations("core.global.ai_assist.quick_ask.review");
  const { applied } = review;
  if (!applied) return null;

  return (
    <div className="flex flex-wrap items-center gap-1">
      <div
        aria-label={t("compare")}
        className="bg-muted relative grid grid-cols-2 rounded-lg p-0.5"
        role="group"
      >
        {/* The thumb slides to the version the document shows. */}
        <span
          aria-hidden="true"
          className={cn(
            "bg-background ease-fluid absolute inset-y-0.5 start-0.5 w-[calc(50%-0.125rem)] rounded-md shadow-xs transition-[translate] duration-200 motion-reduce:transition-none",
            applied.showing === "result" &&
              "translate-x-full rtl:-translate-x-full",
          )}
        />
        {(["original", "result"] as const).map(version => (
          <button
            aria-pressed={applied.showing === version}
            className={cn(
              "relative h-7 rounded-md px-2.5 text-xs font-medium transition-colors duration-150",
              applied.showing === version
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
            key={version}
            onClick={() => {
              review.swap(version);
            }}
            type="button"
          >
            {version === "original"
              ? t("original")
              : selection
                ? t("rewritten")
                : t("written")}
          </button>
        ))}
      </div>
      <Button
        onClick={() => void review.tryAgain()}
        size="sm"
        type="button"
        variant="ghost"
      >
        <ArrowsClockwiseIcon aria-hidden="true" />
        {t("retry")}
      </Button>
      <Button onClick={review.undo} size="sm" type="button" variant="ghost">
        <ArrowUUpLeftIcon aria-hidden="true" />
        {t("undo")}
      </Button>
      <Button autoFocus onClick={review.done} size="sm" type="button">
        <CheckIcon aria-hidden="true" />
        {t("done")}
      </Button>
    </div>
  );
};
