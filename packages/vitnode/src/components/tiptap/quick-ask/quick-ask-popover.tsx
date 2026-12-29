import type { Editor } from "@tiptap/react";

import { ArrowBendDownLeftIcon, SparkleIcon } from "@phosphor-icons/react/ssr";
import { QueryClientContext } from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import { useAvailableAiActions } from "@/components/ai/use-available-ai-actions";
import {
  useMultiLangLanguage,
  useMultiLangSelected,
} from "@/components/form/fields/multi-lang-language";
import { Kbd } from "@/components/ui/kbd";
import {
  MentionPrompt,
  type PromptSuggestion,
} from "@/components/ui/mention-prompt";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { aiAssistScope, estimateAiAction } from "@/lib/ai/stream-client";

import {
  BLOCK_COMMAND_GROUPS,
  BLOCK_COMMANDS,
  type BlockCommand,
  matchBlockCommands,
} from "../block-commands";
import {
  CARET_GROUPS,
  CARET_TILES,
  isQuickAskRequestAllowed,
  QUICK_ASK_ACTION,
  QUICK_ASK_OPERATIONS,
  QUICK_ASK_REWRITE_ACTION,
  quickAskCall,
  type QuickAskOperation,
  type QuickAskRequest,
  SELECTION_GROUPS,
  SELECTION_TILES,
  useQuickAskRun,
} from "./quick-ask-actions";
import {
  QuickAskReviewBar,
  QuickAskStreamingRow,
  useQuickAskReview,
} from "./quick-ask-review";
import {
  type QuickAskSession,
  usePromptFocus,
  useQuickAskSession,
} from "./use-quick-ask-session";

interface Available {
  ask: boolean;
  rewrite: boolean;
}

type Item =
  | {
      block: BlockCommand;
      group: string;
      id: string;
      kind: "block";
      label: string;
    }
  | { group: string; id: string; kind: "custom"; label: string }
  | {
      group: string;
      id: string;
      kind: "operation";
      label: string;
      operation: QuickAskOperation;
    };

const NO_AI: Available = { ask: false, rewrite: false };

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
}: QuickAskProps & { available: Available }) => {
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
  available: Available;
  editor: Editor;
  mentionsEnabled?: boolean;
  mode: QuickAskSession["mode"];
  onExited: () => void;
  /** `false` while the popover animates out after its session closed. */
  open: boolean;
  quickAsk: ReturnType<typeof useQuickAskSession>;
}) => {
  const t = useTranslations("core.global.ai_assist.quick_ask");
  const assist = useTranslations("core.global.ai_assist");
  const tBlocks = useTranslations("core.global.editor.blocks");
  const lockedLanguage = useMultiLangLanguage();
  const selectedLanguage = useMultiLangSelected();
  const interfaceLocale = useLocale();
  const locale = lockedLanguage ?? selectedLanguage ?? interfaceLocale;
  const scope = aiAssistScope();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const listRef = React.useRef<HTMLDivElement>(null);
  const baseId = React.useId();
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(0);
  const [estimate, setEstimate] = React.useState<null | string>(null);
  const runner = useQuickAskRun({
    editor,
    locale,
    range: quickAsk.range,
    scope,
  });
  const review = useQuickAskReview({ editor, quickAsk, runner, scope });
  usePromptFocus(quickAsk, inputRef, text => {
    setQuery(previous => previous + text);
  });
  // Base UI only plays the enter transition for a popover that opens after it
  // mounted, so open on the next frame.
  const [entered, setEntered] = React.useState(false);
  React.useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setEntered(true);
    });

    return () => {
      cancelAnimationFrame(frame);
    };
  }, []);

  const selection = mode === "selection";
  const focused = open && quickAsk.session?.focus === true;

  // The cost bound, once the writer actually engages with a selection.
  const loadEstimate = React.useEffectEvent((isCurrent: () => boolean) => {
    if (!selection || !available.rewrite) return;
    const { from, to } = quickAsk.range();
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
      scope,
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

  const hasAi = selection ? available.rewrite || available.ask : available.ask;
  const allowed = (request: QuickAskRequest) =>
    isQuickAskRequestAllowed(request, available);

  const q = query.trim().toLowerCase();
  const matches = (label: string, keywords: string) =>
    !q || label.toLowerCase().includes(q) || keywords.includes(q);

  const label = (operation: QuickAskOperation) =>
    t(`operation.${operation.id}`);
  const toItem = (operation: QuickAskOperation, group: string): Item => ({
    group,
    id: operation.id,
    kind: "operation",
    label: label(operation),
    operation,
  });

  // Reuse only member labels already visible in this document. No directory
  // queries, identifiers, or extra document context go into a custom prompt.
  const members = React.useMemo(() => {
    const names = new Set<string>();
    if (available.ask && mentionsEnabled) {
      editor.state.doc.descendants(node => {
        if (node.type.name !== "mention") return;
        const name: unknown = node.attrs.label;
        if (typeof name === "string" && name.trim()) names.add(name.trim());
      });
    }

    return names;
  }, [available.ask, editor, mentionsEnabled]);
  const suggestions: PromptSuggestion[] = [];
  if (available.ask) {
    const assistant = assist("button");
    suggestions.push({
      icon: <SparkleIcon aria-hidden weight="duotone" />,
      label: assistant,
      trigger: "@",
    });
    for (const name of members) {
      if (name !== assistant) suggestions.push({ label: name, trigger: "@" });
    }
  }

  // Unfiltered, the two headline actions render as tiles above the list.
  const tiles = (selection ? SELECTION_TILES : CARET_TILES).filter(operation =>
    allowed({ kind: "operation", operation }),
  );
  const tileCount = q ? 0 : tiles.length;
  const items: Item[] = q ? [] : tiles.map(operation => toItem(operation, ""));
  for (const group of selection ? SELECTION_GROUPS : CARET_GROUPS) {
    for (const operation of group.operations) {
      if (!allowed({ kind: "operation", operation })) continue;
      if (available.ask) {
        suggestions.push({
          icon: operation.icon,
          keywords: operation.keywords,
          label: label(operation),
          trigger: "/",
        });
      }
      if (!q && tiles.includes(operation)) continue;
      if (matches(label(operation), operation.keywords)) {
        items.push(toItem(operation, t(`groups.${group.id}`)));
      }
    }
  }
  if (!selection) {
    const blocks = matchBlockCommands({
      commands: BLOCK_COMMANDS,
      getTitle: block => tBlocks(`${block.id}.title`),
      query,
    });
    for (const group of BLOCK_COMMAND_GROUPS) {
      for (const block of blocks.filter(command => command.group === group)) {
        items.push({
          block,
          group: tBlocks(`groups.${group}`),
          id: block.id,
          kind: "block",
          label: tBlocks(`${block.id}.title`),
        });
      }
    }
  }
  // A matching action or block wins Enter; free text falls through to the AI.
  if (q && allowed({ instruction: q, kind: "custom" })) {
    items.push({
      group: items.length === 0 ? "" : t("or_ask"),
      id: "custom",
      kind: "custom",
      label: query.trim(),
    });
  }
  const activeIndex = Math.min(active, Math.max(0, items.length - 1));
  const optionId = (item: Item) => `${baseId}-${item.id}`;

  const choose = (item: Item | undefined) => {
    if (!item) return;
    if (item.kind === "block") {
      const { from } = quickAsk.range();
      quickAsk.close();
      editor.chain().focus().setTextSelection(from).run();
      item.block.run(editor);

      return;
    }
    setQuery("");
    void review.write(
      item.kind === "custom"
        ? { instruction: item.label, kind: "custom" }
        : { kind: "operation", operation: item.operation },
    );
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (items.length === 0) return;
      const delta = event.key === "ArrowDown" ? 1 : -1;
      const next = (activeIndex + delta + items.length) % items.length;
      setActive(next);
      listRef.current
        ?.querySelector(`[data-index="${next}"]`)
        ?.scrollIntoView({ block: "nearest" });
    } else if (
      tileCount === 2 &&
      activeIndex < tileCount &&
      (event.key === "ArrowRight" || event.key === "ArrowLeft")
    ) {
      event.preventDefault();
      setActive(activeIndex === 0 ? 1 : 0);
    } else if (event.key === "Backspace" && !query && !selection) {
      // Like deleting the "/".
      event.preventDefault();
      quickAsk.close({ restoreFocus: true });
    }
  };

  const optionProps = (item: Item, index: number) => ({
    "aria-selected": index === activeIndex,
    "data-index": index,
    id: optionId(item),
    onClick: () => {
      choose(item);
    },
    onMouseDown: (event: React.MouseEvent) => {
      // Keep focus (and the selection) where it is.
      event.preventDefault();
    },
    onMouseMove: () => {
      if (index !== activeIndex) setActive(index);
    },
    role: "option" as const,
  });

  const stage =
    runner.phase.kind === "streaming"
      ? "streaming"
      : review.applied
        ? "review"
        : "prompt";
  const streamingLabel =
    runner.phase.kind === "streaming"
      ? runner.phase.request.kind === "custom"
        ? runner.phase.request.instruction
        : t(`progress.${runner.phase.request.operation.id}`)
      : "";
  const promptKey = selection ? "selection" : hasAi ? "caret" : "blocks";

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
          literalSlash: escape && !query && runner.phase.kind !== "streaming",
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
          {stage === "streaming" ? (
            <div className="p-2">
              <QuickAskStreamingRow
                label={streamingLabel}
                onStop={runner.stop}
              />
            </div>
          ) : stage === "review" ? (
            <div className="p-2">
              <QuickAskReviewBar review={review} selection={selection} />
            </div>
          ) : (
            <div className="flex w-[23rem] max-w-[calc(100vw-2rem)] flex-col">
              <MentionPrompt
                emptyLabel={t("no_matches")}
                fallbackActiveId={
                  items[activeIndex] ? optionId(items[activeIndex]) : undefined
                }
                fallbackListId={`${baseId}-list`}
                icon={
                  <SparkleIcon
                    aria-hidden
                    className="text-primary size-4 shrink-0"
                    weight="duotone"
                  />
                }
                inputRef={inputRef}
                label={t(`prompt_label.${promptKey}`)}
                onFocus={quickAsk.focusPrompt}
                onKeyDown={onKeyDown}
                onSubmit={() => choose(items[activeIndex])}
                onValueChange={value => {
                  setQuery(value);
                  setActive(0);
                }}
                placeholder={t(`prompt.${promptKey}`)}
                suggestions={suggestions}
                value={query}
              >
                {runner.phase.kind === "error" ? (
                  <p
                    className="text-destructive border-t px-3.5 py-2.5 text-sm leading-relaxed"
                    role="alert"
                  >
                    {runner.phase.message}
                  </p>
                ) : null}

                <div
                  aria-label={t("actions")}
                  className="flex max-h-80 flex-col gap-0.5 overflow-y-auto overscroll-contain border-t p-1.5"
                  id={`${baseId}-list`}
                  ref={listRef}
                  role="listbox"
                >
                  {tileCount > 0 ? (
                    <div
                      className="grid shrink-0 grid-cols-2 gap-1.5 pb-1"
                      role="presentation"
                    >
                      {items.slice(0, tileCount).map((item, index) => (
                        <div
                          {...optionProps(item, index)}
                          className={cn(
                            "flex h-18 cursor-default flex-col items-center justify-center gap-1.5 rounded-lg text-sm font-medium transition-[background-color,scale] duration-150 ease-out select-none motion-safe:not-focus-visible:active:scale-97 motion-reduce:transition-none [&_svg]:size-5",
                            index === activeIndex
                              ? "bg-accent text-accent-foreground"
                              : "bg-muted/60",
                          )}
                          key={item.id}
                        >
                          <span
                            aria-hidden="true"
                            className="text-muted-foreground flex"
                          >
                            {item.kind === "operation"
                              ? item.operation.icon
                              : null}
                          </span>
                          {item.label}
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {items.length === 0 ? (
                    <p
                      className="text-muted-foreground px-2.5 py-3 text-sm"
                      role="status"
                    >
                      {t("no_matches")}
                    </p>
                  ) : (
                    items.slice(tileCount).map((item, offset) => {
                      const index = offset + tileCount;
                      const previous =
                        index > tileCount ? items[index - 1] : null;
                      const header =
                        item.group !== (previous?.group ?? "")
                          ? item.group
                          : "";
                      const isActive = index === activeIndex;

                      return (
                        <React.Fragment key={item.id}>
                          {header ? (
                            <div
                              className="text-muted-foreground shrink-0 px-2.5 pt-2.5 pb-1 text-xs font-medium"
                              role="presentation"
                            >
                              {header}
                            </div>
                          ) : null}
                          <div
                            {...optionProps(item, index)}
                            className={cn(
                              "flex h-9 shrink-0 cursor-default items-center gap-3 rounded-md px-2.5 text-sm select-none",
                              isActive && "bg-accent text-accent-foreground",
                            )}
                          >
                            <span className="text-muted-foreground flex size-5 shrink-0 items-center justify-center [&_svg]:size-4">
                              {item.kind === "custom" ? (
                                <SparkleIcon
                                  aria-hidden
                                  className="text-primary"
                                  weight="duotone"
                                />
                              ) : item.kind === "operation" ? (
                                item.operation.icon
                              ) : (
                                item.block.icon
                              )}
                            </span>
                            <span className="min-w-0 flex-1 truncate">
                              {item.kind === "custom"
                                ? t(
                                    `custom_row.${selection ? "selection" : "caret"}`,
                                    {
                                      prompt: item.label,
                                    },
                                  )
                                : item.label}
                            </span>
                            {isActive ? (
                              <ArrowBendDownLeftIcon
                                aria-hidden="true"
                                className="text-muted-foreground size-3.5"
                              />
                            ) : null}
                          </div>
                        </React.Fragment>
                      );
                    })
                  )}
                </div>
              </MentionPrompt>

              <div className="text-muted-foreground bg-muted/40 flex flex-wrap items-center gap-x-3 gap-y-1 border-t px-3.5 py-2 text-xs">
                <span className="flex items-center gap-1">
                  <Kbd>↑</Kbd>
                  <Kbd>↓</Kbd> {t("hints.navigate")}
                </span>
                <span className="flex items-center gap-1">
                  <Kbd>↵</Kbd> {t("hints.run")}
                </span>
                <span className="flex items-center gap-1">
                  <Kbd>esc</Kbd>{" "}
                  {selection ? t("hints.close") : t("hints.type_slash")}
                </span>
                {estimate ? (
                  <span className="ms-auto tabular-nums">
                    {t("estimate", { points: estimate })}
                  </span>
                ) : null}
              </div>
            </div>
          )}
        </QuickAskMorph>
      </PopoverContent>
    </Popover>
  );
};
