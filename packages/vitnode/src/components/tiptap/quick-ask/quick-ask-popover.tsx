import type { Editor } from "@tiptap/react";

import { QueryClientContext } from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { useAvailableAiActions } from "@/components/ai/use-available-ai-actions";
import {
  useMultiLangLanguage,
  useMultiLangSelected,
} from "@/components/form/fields/multi-lang-language";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { aiAssistScope, estimateAiAction } from "@/lib/ai/stream-client";

import {
  QUICK_ASK_ACTION,
  QUICK_ASK_OPERATIONS,
  QUICK_ASK_REWRITE_ACTION,
  quickAskCall,
  type QuickAskRequest,
  useQuickAskRun,
} from "./quick-ask-actions";
import { QuickAskHints, QuickAskList, QuickAskPrompt } from "./quick-ask-list";
import {
  QuickAskReviewBar,
  QuickAskStreamingRow,
  useQuickAskReview,
} from "./quick-ask-review";
import {
  type QuickAskAvailable,
  type QuickAskItem,
  useQuickAskMenu,
} from "./use-quick-ask-menu";
import {
  type QuickAskRange,
  type QuickAskSession,
  usePromptFocus,
  useQuickAskSession,
} from "./use-quick-ask-session";

const NO_AI: QuickAskAvailable = { ask: false, rewrite: false };

interface QuickAskProps {
  editor: Editor;
  mentionsEnabled?: boolean;
}

const AvailableQuickAsk = ({ editor, mentionsEnabled }: QuickAskProps) => {
  const { data: actions = [] } = useAvailableAiActions(aiAssistScope());

  return (
    <QuickAskPopoverContent
      available={{
        ask: actions.includes(QUICK_ASK_ACTION),
        rewrite: actions.includes(QUICK_ASK_REWRITE_ACTION),
      }}
      editor={editor}
      mentionsEnabled={mentionsEnabled}
    />
  );
};

/**
 * Quick Ask: the popover that opens next to the text from `/`, Mod+J or a text
 * selection. One prompt above one filterable list of AI
 * actions (and, at the caret, the editor's block commands); an AI answer is
 * written straight into the document and reviewed there. Without AI access (or
 * outside a QueryClient) it is the `/` block menu only.
 */
export const QuickAskPopover = (props: QuickAskProps) =>
  React.use(QueryClientContext) ? (
    <AvailableQuickAsk {...props} />
  ) : (
    <QuickAskPopoverContent available={NO_AI} {...props} />
  );

const QuickAskPopoverContent = ({
  available,
  editor,
  mentionsEnabled,
}: QuickAskProps & { available: QuickAskAvailable }) => {
  const quickAsk = useQuickAskSession(editor, {
    selectionTrigger: available.rewrite || available.ask,
  });
  const { anchor, session } = quickAsk;
  // The session on screen. It outlives its close by the exit animation; a new
  // session replaces it at once.
  const [shown, setShown] = React.useState<null | {
    anchor: NonNullable<typeof anchor>;
    session: QuickAskSession;
  }>(null);
  if (session && anchor && shown?.session.id !== session.id) {
    setShown({ anchor, session });
  }

  if (!shown) return null;
  const { id } = shown.session;

  return (
    <QuickAskPanel
      anchor={shown.anchor}
      available={available}
      editor={editor}
      key={id}
      mentionsEnabled={mentionsEnabled}
      mode={shown.session.mode}
      onExited={() => {
        setShown(current => (current?.session.id === id ? null : current));
      }}
      open={session?.id === id}
      quickAsk={quickAsk}
    />
  );
};

/**
 * Resizes smoothly to its content when `stage` changes (prompt → writing →
 * review) while the new content fades in. Other size changes, such as the list
 * shrinking as you type, apply at once: they follow the keyboard.
 */
const QuickAskMorph = ({
  children,
  stage,
}: {
  children: React.ReactNode;
  stage: string;
}) => {
  const innerRef = React.useRef<HTMLDivElement>(null);
  const [size, setSize] = React.useState<null | {
    height: number;
    width: number;
  }>(null);
  const [morphing, setMorphing] = React.useState(false);
  const [settledStage, setSettledStage] = React.useState(stage);

  if (settledStage !== stage) {
    setSettledStage(stage);
    setMorphing(true);
  }

  React.useEffect(() => {
    if (!morphing) return;
    const timer = setTimeout(() => {
      setMorphing(false);
    }, MORPH_MS + 50);

    return () => {
      clearTimeout(timer);
    };
  }, [morphing, stage]);

  React.useLayoutEffect(() => {
    const element = innerRef.current;
    if (!element) return;
    const measure = () => {
      setSize({ height: element.offsetHeight, width: element.offsetWidth });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <div
      className="overflow-hidden ease-in-out data-morphing:transition-[width,height] data-morphing:duration-200 motion-reduce:transition-none"
      data-morphing={morphing ? "" : undefined}
      style={size ?? undefined}
    >
      <div className="w-max max-w-(--available-width)" ref={innerRef}>
        <div
          className={cn(
            morphing &&
              "animate-in fade-in-0 ease-fluid duration-200 motion-reduce:duration-150",
          )}
          key={stage}
        >
          {children}
        </div>
      </div>
    </div>
  );
};

const MORPH_MS = 200;

/**
 * Base UI only plays the enter transition for a popover that opens after it
 * mounted, so open on the next frame.
 */
const useEntered = () => {
  const [entered, setEntered] = React.useState(false);
  React.useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setEntered(true);
    });

    return () => {
      cancelAnimationFrame(frame);
    };
  }, []);

  return entered;
};

/** The cost bound of a rewrite, once the writer engages with a selection. */
const useRewriteEstimate = ({
  editor,
  enabled,
  focused,
  locale,
  range,
}: {
  editor: Editor;
  enabled: boolean;
  /** The prompt has focus. */
  focused: boolean;
  locale: string;
  range: () => QuickAskRange;
}) => {
  const [estimate, setEstimate] = React.useState<null | string>(null);
  const loadEstimate = React.useEffectEvent((isCurrent: () => boolean) => {
    if (!enabled) return;
    const { from, to } = range();
    void estimateAiAction({
      ...quickAskCall(
        { kind: "operation", operation: QUICK_ASK_OPERATIONS.rewrite },
        {
          after: "",
          before: "",
          locale,
          selection: editor.state.doc.textBetween(from, to, "\n", " "),
        },
      ),
      scope: aiAssistScope(),
    }).then(points => {
      if (isCurrent()) setEstimate(points);
    });
  });
  React.useEffect(() => {
    if (!focused) return;
    let current = true;
    loadEstimate(() => current);

    return () => {
      current = false;
    };
  }, [focused]);

  return estimate;
};

/** Names what the AI is writing while it streams. */
const QuickAskProgress = ({
  onStop,
  request,
}: {
  onStop: () => void;
  request: QuickAskRequest;
}) => {
  const t = useTranslations("core.global.ai_assist.quick_ask");

  return (
    <QuickAskStreamingRow
      label={
        request.kind === "custom"
          ? request.instruction
          : t(`progress.${request.operation.id}`)
      }
      onStop={onStop}
    />
  );
};

const QuickAskPanel = ({
  anchor,
  available,
  editor,
  mentionsEnabled,
  mode,
  onExited,
  open,
  quickAsk,
}: {
  anchor: NonNullable<ReturnType<typeof useQuickAskSession>["anchor"]>;
  available: QuickAskAvailable;
  editor: Editor;
  mentionsEnabled?: boolean;
  mode: QuickAskSession["mode"];
  onExited: () => void;
  /** `false` while the popover animates out after its session closed. */
  open: boolean;
  quickAsk: ReturnType<typeof useQuickAskSession>;
}) => {
  const lockedLanguage = useMultiLangLanguage();
  const selectedLanguage = useMultiLangSelected();
  const interfaceLocale = useLocale();
  const locale = lockedLanguage ?? selectedLanguage ?? interfaceLocale;
  const scope = aiAssistScope();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const selection = mode === "selection";
  const menu = useQuickAskMenu({
    available,
    onBackspaceOut: () => {
      quickAsk.close({ restoreFocus: true });
    },
    selection,
  });
  const runner = useQuickAskRun({
    editor,
    locale,
    range: quickAsk.range,
    scope,
  });
  const review = useQuickAskReview({ editor, quickAsk, runner, scope });
  usePromptFocus(quickAsk, inputRef, text => {
    menu.setQuery(previous => previous + text);
  });
  const entered = useEntered();
  const estimate = useRewriteEstimate({
    editor,
    enabled: selection && available.rewrite,
    focused: open && quickAsk.session?.focus === true,
    locale,
    range: quickAsk.range,
  });

  const choose = (item: QuickAskItem | undefined) => {
    if (!item) return;
    if (item.kind === "block") {
      const { from } = quickAsk.range();
      quickAsk.close();
      editor.chain().focus().setTextSelection(from).run();
      item.block.run(editor);

      return;
    }
    menu.setQuery("");
    void review.write(
      item.kind === "custom"
        ? { instruction: item.label, kind: "custom" }
        : { kind: "operation", operation: item.operation },
    );
  };

  const stage =
    runner.phase.kind === "streaming"
      ? "streaming"
      : review.applied
        ? "review"
        : "prompt";

  return (
    <Popover
      onOpenChange={(open, details) => {
        if (open) return;
        runner.stop();
        if (review.applied) {
          review.done();

          return;
        }
        const escape = details.reason === "escape-key";
        quickAsk.close({
          literalSlash:
            escape && !menu.query && runner.phase.kind !== "streaming",
          restoreFocus: escape,
        });
      }}
      onOpenChangeComplete={next => {
        if (!next) onExited();
      }}
      open={open && entered}
    >
      <PopoverContent
        align="start"
        anchor={anchor}
        className="w-auto gap-0 overflow-x-hidden p-0"
        finalFocus={false}
        initialFocus={false}
        sideOffset={6}
      >
        <QuickAskMorph stage={stage}>
          {runner.phase.kind === "streaming" ? (
            <div className="p-2">
              <QuickAskProgress
                onStop={runner.stop}
                request={runner.phase.request}
              />
            </div>
          ) : stage === "review" ? (
            <div className="p-2">
              <QuickAskReviewBar review={review} selection={selection} />
            </div>
          ) : (
            <div className="flex w-[23rem] max-w-[calc(100vw-2rem)] flex-col">
              <QuickAskPrompt
                editor={editor}
                mentionsEnabled={mentionsEnabled}
                inputRef={inputRef}
                menu={menu}
                onChoose={choose}
                onFocus={quickAsk.focusPrompt}
              >
                {runner.phase.kind === "error" ? (
                  <p
                    className="text-destructive border-t px-3.5 py-2.5 text-sm leading-relaxed"
                    role="alert"
                  >
                    {runner.phase.message}
                  </p>
                ) : null}

                <QuickAskList menu={menu} onChoose={choose} />
              </QuickAskPrompt>

              <QuickAskHints estimate={estimate} selection={selection} />
            </div>
          )}
        </QuickAskMorph>
      </PopoverContent>
    </Popover>
  );
};
