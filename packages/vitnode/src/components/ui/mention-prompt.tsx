import {
  ArrowBendDownLeftIcon,
  ArrowUpIcon,
  AtIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

import { Button } from "./button";
import { Kbd } from "./kbd";
import { Popover, PopoverContent } from "./popover";
import { TooltipWithContent } from "./tooltip";
import { usePointerGlide } from "./use-pointer-glide";

type Trigger = "/" | "@";
type Field = HTMLInputElement | HTMLTextAreaElement;

/** One suggestion. Only the trigger and visible label are inserted into the prompt. */
export interface PromptSuggestion {
  /** A second line in the list, such as a job or what the command does. */
  description?: string;
  /** Heading above the first suggestion of a group. Keep a group's suggestions together. */
  group?: string;
  icon?: React.ReactNode;
  keywords?: string;
  label: string;
  trigger: Trigger;
}

export interface MentionPromptProps {
  emptyLabel: string;
  inputRef?: React.RefObject<Field | null>;
  label: string;
  onFocus?: () => void;
  onKeyDown?: React.KeyboardEventHandler<Field>;
  onSubmit: () => void;
  onValueChange: (value: string) => void;
  placeholder?: string;
  suggestions: readonly PromptSuggestion[];
  value: string;
}

export interface MentionPromptComposerProps extends MentionPromptProps {
  /** Short help beside the buttons, shown while the field is in use. */
  hint?: string;
  /** Copy for the keys under the open list. Hidden on touch screens. */
  keyLabels?: { close: string; move: string; pick: string };
  submitLabel: string;
  /** Labels of the buttons that type `@` and `/`. */
  triggerLabels: Partial<Record<Trigger, string>>;
}

const TOKEN_END = /^(?:\s|$)/u;
const token = ({ label, trigger }: PromptSuggestion) => trigger + label;
const byLength = (a: string, b: string) => b.length - a.length;

interface Segment {
  kind: "mention" | "query" | "text";
  start: number;
  text: string;
}

/** Splits the value into plain text and the suggestions it already names. */
const toSegments = (
  value: string,
  suggestions: readonly PromptSuggestion[],
  query: null | { end: number; start: number },
) => {
  const tokens = suggestions.map(token).sort(byLength);
  const segments: Segment[] = [];
  let from = 0;
  const push = (kind: Segment["kind"], start: number, end: number) => {
    if (start > from) {
      segments.push({
        kind: "text",
        start: from,
        text: value.slice(from, start),
      });
    }
    segments.push({ kind, start, text: value.slice(start, end) });
    from = end;
  };
  for (const match of value.matchAll(/(?:^|\s)[@/]/gu)) {
    const start = match.index + match[0].length - 1;
    if (start < from) continue;
    if (start === query?.start) {
      push("query", start, query.end);
      continue;
    }
    const text = tokens.find(
      candidate =>
        value.startsWith(candidate, start) &&
        TOKEN_END.test(value.slice(start + candidate.length)),
    );
    if (text) push("mention", start, start + text.length);
  }
  if (from < value.length) {
    segments.push({ kind: "text", start: from, text: value.slice(from) });
  }

  return segments;
};

/** Caret, suggestions and keys, shared by the one-line prompt and the composer. */
const usePrompt = ({
  inputRef,
  onKeyDown,
  onSubmit,
  onValueChange,
  suggestions,
  value,
}: Pick<
  MentionPromptProps,
  | "inputRef"
  | "onKeyDown"
  | "onSubmit"
  | "onValueChange"
  | "suggestions"
  | "value"
>) => {
  const id = React.useId();
  const localRef = React.useRef<Field>(null);
  const input = inputRef ?? localRef;
  const mirror = React.useRef<HTMLDivElement>(null);
  const pendingCaret = React.useRef<null | number>(null);
  const [caret, setCaret] = React.useState<null | number>(null);
  const [active, setActive] = React.useState(0);
  const [dismissed, setDismissed] = React.useState(false);
  const [composing, setComposing] = React.useState(false);
  const end = caret ?? value.length;
  const match =
    !dismissed &&
    !composing &&
    /(?:^|\s)([@/])([\p{L}\p{M}\p{N}_.-]*)$/u.exec(value.slice(0, end));
  const trigger = match && match[1];
  const query = match ? match[2].toLowerCase() : "";
  const options = suggestions.filter(item => item.trigger === trigger);
  const open = options.length > 0;
  const results = options.filter(item =>
    [item.label, item.keywords].some(text =>
      text?.toLowerCase().includes(query),
    ),
  );
  const index = Math.min(active, Math.max(0, results.length - 1));
  const current = results[index];
  const optionId = (position: number) => `${id}-${position}`;

  React.useLayoutEffect(() => {
    const position = pendingCaret.current;
    if (position !== null) {
      input.current?.setSelectionRange(position, position);
      pendingCaret.current = null;
    }
    if (mirror.current)
      mirror.current.scrollLeft = input.current?.scrollLeft ?? 0;
  }, [caret, input, value]);

  /** Writes `next` and puts the caret at `position`. */
  const write = (next: string, position: number) => {
    pendingCaret.current = position;
    setCaret(position);
    setActive(0);
    onValueChange(next);
    input.current?.focus({ preventScroll: true });
  };

  const complete = (item: PromptSuggestion) => {
    if (!match) return;
    const before = value.slice(0, end - match[2].length - 1);
    const after = value.slice(end).replace(/^[\p{L}\p{M}\p{N}_-]*/u, "");
    const prefix = before + token(item) + (/^\s/u.test(after) ? "" : " ");
    write(prefix + after, prefix.length + Number(/^\s/u.test(after)));
  };

  /** Backspace right after a whole mention removes all of it. */
  const removeMention = (field: Field) => {
    const { selectionEnd, selectionStart } = field;
    if (selectionStart === null || selectionStart !== selectionEnd)
      return false;
    if (!TOKEN_END.test(value.slice(selectionStart))) return false;
    const before = value.slice(0, selectionStart);
    const text = suggestions
      .map(token)
      .sort(byLength)
      .find(
        candidate =>
          before.endsWith(candidate) &&
          (before.length === candidate.length ||
            /\s$/u.test(before.slice(0, -candidate.length))),
      );
    if (!text) return false;
    const start = selectionStart - text.length;
    setDismissed(false);
    write(value.slice(0, start) + value.slice(selectionStart), start);

    return true;
  };

  return {
    composing,
    dismiss: () => setDismissed(true),
    fieldProps: {
      onChange: (event: React.ChangeEvent<Field>) => {
        setCaret(event.currentTarget.selectionStart);
        setDismissed(false);
        setActive(0);
        onValueChange(event.currentTarget.value);
      },
      onCompositionEnd: () => setComposing(false),
      onCompositionStart: () => setComposing(true),
      onKeyDown: (event: React.KeyboardEvent<Field>) => {
        if (
          composing ||
          event.nativeEvent.isComposing ||
          event.key === "Process"
        ) {
          event.stopPropagation();

          return;
        }
        if (
          event.key === "Backspace" &&
          !event.altKey &&
          !event.ctrlKey &&
          !event.metaKey &&
          removeMention(event.currentTarget)
        ) {
          event.preventDefault();

          return;
        }
        if (!open) {
          onKeyDown?.(event);

          return;
        }
        const pick =
          event.key === "Enter" || (event.key === "Tab" && !event.shiftKey);
        if (!pick && !["ArrowDown", "ArrowUp", "Escape"].includes(event.key))
          return;
        // Nothing to pick: Tab still leaves the field.
        if (event.key === "Tab" && !current) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "Escape") setDismissed(true);
        else if (pick) {
          if (current) complete(current);
        } else if (results.length) {
          const step = event.key === "ArrowDown" ? 1 : -1;
          const next = (index + step + results.length) % results.length;
          setActive(next);
          document
            .getElementById(optionId(next))
            ?.scrollIntoView({ block: "nearest" });
        }
      },
      onSelect: (event: React.SyntheticEvent<Field>) => {
        const { selectionEnd, selectionStart } = event.currentTarget;
        if (selectionStart !== caret || selectionStart !== selectionEnd) {
          setDismissed(selectionStart !== selectionEnd);
          setActive(0);
        }
        setCaret(selectionStart);
      },
    },
    id,
    input,
    list: {
      activeIndex: index,
      id,
      onActivate: setActive,
      onPick: complete,
      optionId,
      results,
    },
    mirror,
    onSubmit: (event: React.SyntheticEvent) => {
      // A portal may be nested inside a second form in the React tree.
      event.preventDefault();
      event.stopPropagation();
      if (composing) return;
      if (!open) onSubmit();
      else if (current) complete(current);
    },
    open,
    segments: toSegments(
      value,
      suggestions,
      open && match ? { end, start: end - match[2].length - 1 } : null,
    ),
    /** Types `trigger` at the caret, as its own word. */
    type: (next: Trigger) => {
      const position = input.current?.selectionStart ?? value.length;
      const before = value.slice(0, position);
      const text = before && !/\s$/u.test(before) ? ` ${next}` : next;
      setDismissed(false);
      write(before + text + value.slice(position), position + text.length);
    },
  };
};

type PromptList = ReturnType<typeof usePrompt>["list"];

/** The value again behind the native field, so mentions get a chip while editing,
 * selection, clipboard and IME stay native. It holds no markup or member metadata. */
const Mirror = ({
  queryRef,
  segments,
  settle,
}: {
  queryRef?: React.Ref<HTMLSpanElement>;
  segments: readonly Segment[];
  /** Fades new chips in. Off until the first edit, so nothing plays on load. */
  settle: boolean;
}) =>
  segments.map(({ kind, start, text }) =>
    kind === "text" ? (
      text
    ) : (
      <span
        className={cn(
          "rounded-sm box-decoration-clone",
          kind === "mention" && [
            "ring-2",
            text.startsWith("@")
              ? "bg-primary/20 ring-primary/20 dark:bg-primary/35 dark:ring-primary/35"
              : "bg-foreground/10 ring-foreground/10",
            settle &&
              "ease-fluid transition-[background-color,box-shadow] duration-200 motion-reduce:transition-none starting:bg-transparent starting:ring-transparent",
          ],
        )}
        key={`${kind}-${start}`}
        ref={kind === "query" ? queryRef : undefined}
      >
        {text}
      </span>
    ),
  );

const SuggestionList = ({
  className,
  emptyLabel,
  label,
  list: { activeIndex, id, onActivate, onPick, optionId, results },
}: {
  className?: string;
  emptyLabel: string;
  label: string;
  list: PromptList;
}) => {
  const ref = React.useRef<HTMLDivElement>(null);
  const glide = usePointerGlide(ref);

  return (
    <div
      aria-label={label}
      className={cn(
        "isolate max-h-64 overflow-y-auto overscroll-contain p-1.5",
        className,
      )}
      id={id}
      ref={ref}
      role="listbox"
    >
      {results.length === 0 && (
        <p className="text-muted-foreground p-2 text-sm" role="status">
          {emptyLabel}
        </p>
      )}
      {results.map((item, position) => {
        const active = position === activeIndex;
        const heading =
          item.group !== results[position - 1]?.group ? item.group : undefined;

        return (
          <React.Fragment key={token(item)}>
            {heading && (
              <div
                className="text-muted-foreground px-2.5 pt-2 pb-1 text-xs font-medium not-first:pt-3"
                role="presentation"
              >
                {heading}
              </div>
            )}
            <div
              aria-selected={active}
              className="aria-selected:text-accent-foreground relative flex min-h-9 cursor-default items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm select-none pointer-coarse:min-h-11"
              id={optionId(position)}
              onClick={() => onPick(item)}
              onMouseDown={event => event.preventDefault()}
              onMouseMove={() => {
                if (active) return;
                glide.leave();
                onActivate(position);
              }}
              role="option"
            >
              {active && (
                <span
                  aria-hidden
                  className="bg-accent pointer-events-none absolute inset-0 -z-10 origin-top rounded-[inherit]"
                  data-glide
                />
              )}
              <span
                aria-hidden
                className="text-muted-foreground flex size-6 shrink-0 items-center justify-center [&>svg]:size-4.5"
              >
                {item.icon ?? item.trigger}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate leading-5 font-medium">
                  {item.trigger === "/" ? token(item) : item.label}
                </span>
                {item.description && (
                  <span className="text-muted-foreground truncate text-xs leading-4">
                    {item.description}
                  </span>
                )}
              </span>
              {active && (
                <ArrowBendDownLeftIcon
                  aria-hidden
                  className="text-muted-foreground size-3.5 shrink-0 pointer-coarse:hidden"
                />
              )}
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
};

/**
 * A controlled, plain-text prompt on one line, with its list underneath. Use it
 * inside a popover or a dialog. Enter completes a suggestion before submitting.
 */
export const MentionPrompt = ({
  children,
  emptyLabel,
  fallbackActiveId,
  fallbackListId,
  icon,
  label,
  onFocus,
  placeholder,
  suggestions,
  value,
  ...props
}: MentionPromptProps & {
  /** Optional action list shown when no trigger is being completed. */
  children?: React.ReactNode;
  fallbackActiveId?: string;
  fallbackListId?: string;
  icon?: React.ReactNode;
}) => {
  const prompt = usePrompt({ ...props, suggestions, value });
  const { id, input, list, mirror, open, segments } = prompt;
  const [touched, setTouched] = React.useState(false);
  const current = list.results[list.activeIndex];

  return (
    <>
      <form
        className="flex items-center gap-2.5 px-3.5"
        onSubmit={prompt.onSubmit}
      >
        {icon}
        <div className="relative min-w-0 flex-1 text-base pointer-fine:text-sm">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center overflow-hidden"
          >
            <div
              className="w-full overflow-hidden py-1 whitespace-pre text-transparent"
              ref={mirror}
            >
              <Mirror segments={segments} settle={touched} />
            </div>
          </div>
          <input
            {...prompt.fieldProps}
            aria-activedescendant={
              open
                ? current && list.optionId(list.activeIndex)
                : fallbackActiveId
            }
            aria-autocomplete="list"
            aria-controls={open ? id : fallbackListId}
            aria-expanded={open || !!fallbackListId}
            aria-label={label}
            autoComplete="off"
            className="placeholder:text-muted-foreground relative h-12 w-full bg-transparent outline-none"
            onFocus={() => {
              setTouched(true);
              onFocus?.();
            }}
            onScroll={event => {
              if (mirror.current)
                mirror.current.scrollLeft = event.currentTarget.scrollLeft;
            }}
            placeholder={placeholder}
            ref={input as React.Ref<HTMLInputElement>}
            role="combobox"
            spellCheck={false}
            value={value}
          />
        </div>
        {!value && suggestions.length > 0 && (
          <span aria-hidden className="text-muted-foreground text-xs">
            {Array.from(new Set(suggestions.map(item => item.trigger))).join(
              "  ",
            )}
          </span>
        )}
      </form>
      {open ? (
        <SuggestionList
          className="border-t"
          emptyLabel={emptyLabel}
          label={label}
          list={list}
        />
      ) : (
        children
      )}
    </>
  );
};

/**
 * A message field where `@` brings in people and `/` picks a command. The list
 * opens at the word being typed and picks become chips in the text. The value
 * stays plain text. Place it in a card; the caller sends the message.
 *
 * @example
 * <Card variant="secondary">
 *   <CardPanel>
 *     <MentionPromptComposer {...props} submitLabel="Send" />
 *   </CardPanel>
 * </Card>
 */
export const MentionPromptComposer = ({
  emptyLabel,
  hint,
  keyLabels,
  label,
  onFocus,
  onSubmit,
  placeholder,
  submitLabel,
  suggestions,
  triggerLabels,
  value,
  ...props
}: MentionPromptComposerProps) => {
  const prompt = usePrompt({ ...props, onSubmit, suggestions, value });
  const { id, input, list, mirror, segments } = prompt;
  const queryRef = React.useRef<HTMLSpanElement>(null);
  const lastSpot = React.useRef<DOMRect>(null);
  const [focused, setFocused] = React.useState(false);
  const [touched, setTouched] = React.useState(false);
  const open = prompt.open && focused;
  // The list keeps its last rows while it closes.
  const [lastList, setLastList] = React.useState(list);
  const key = list.results.map(token).join("\n");
  if (
    open &&
    (lastList.activeIndex !== list.activeIndex ||
      lastList.results.map(token).join("\n") !== key)
  ) {
    setLastList(list);
  }
  const current = list.results[list.activeIndex];
  const triggers = (["@", "/"] as const).filter(trigger =>
    suggestions.some(item => item.trigger === trigger),
  );

  // Follows the start of the word being typed, and stays there while it closes.
  const [anchor] = React.useState(() => ({
    getBoundingClientRect: () => {
      const spot = queryRef.current?.getClientRects()[0];
      if (spot) lastSpot.current = spot;

      return (
        lastSpot.current ??
        mirror.current?.getBoundingClientRect() ??
        new DOMRect()
      );
    },
  }));

  return (
    <form
      className="group/composer flex min-w-0 flex-col gap-2 p-3"
      onSubmit={event => {
        // A portal may be nested inside a second form in the React tree.
        event.preventDefault();
        event.stopPropagation();
        if (value.trim() && !prompt.composing) onSubmit();
        input.current?.focus({ preventScroll: true });
      }}
    >
      <div className="max-h-48 overflow-y-auto overscroll-contain px-1 pt-0.5">
        {/* The mirror takes the height of the text and the field covers it. */}
        <div className="relative text-base leading-7 pointer-fine:text-sm pointer-fine:leading-6">
          <div
            aria-hidden="true"
            className="pointer-events-none min-h-14 wrap-break-word whitespace-pre-wrap text-transparent pointer-fine:min-h-12"
            ref={mirror}
          >
            <Mirror queryRef={queryRef} segments={segments} settle={touched} />
            {"\u200b"}
          </div>
          <textarea
            {...prompt.fieldProps}
            aria-activedescendant={
              open && current ? list.optionId(list.activeIndex) : undefined
            }
            aria-autocomplete="list"
            aria-controls={open ? id : undefined}
            aria-expanded={open}
            aria-label={label}
            autoComplete="off"
            className="placeholder:text-muted-foreground absolute inset-0 size-full resize-none overflow-hidden bg-transparent outline-none"
            enterKeyHint="send"
            onBlur={() => setFocused(false)}
            onChange={event => {
              setFocused(true);
              setTouched(true);
              prompt.fieldProps.onChange(event);
            }}
            onFocus={() => {
              setFocused(true);
              setTouched(true);
              onFocus?.();
            }}
            onKeyDown={event => {
              prompt.fieldProps.onKeyDown(event);
              if (
                event.key !== "Enter" ||
                event.shiftKey ||
                event.defaultPrevented ||
                prompt.composing ||
                event.nativeEvent.isComposing
              )
                return;
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }}
            placeholder={placeholder}
            ref={input as React.Ref<HTMLTextAreaElement>}
            role="combobox"
            spellCheck={false}
            value={value}
          />
        </div>
      </div>

      <div className="flex items-center gap-1">
        {triggers.map(trigger => {
          const name = triggerLabels[trigger];
          if (!name) return null;

          return (
            <TooltipWithContent key={trigger} text={name}>
              <Button
                aria-label={name}
                onClick={() => {
                  setFocused(true);
                  prompt.type(trigger);
                }}
                onMouseDown={event => event.preventDefault()}
                size="icon-sm"
                type="button"
                variant="ghost"
              >
                {trigger === "@" ? (
                  <AtIcon aria-hidden className="size-4.5" />
                ) : (
                  <span
                    aria-hidden
                    className="grid size-4 place-items-center rounded-sm border border-current font-mono text-[0.625rem] leading-none"
                  >
                    /
                  </span>
                )}
              </Button>
            </TooltipWithContent>
          );
        })}
        {hint && (
          <span
            aria-hidden
            className={cn(
              "text-muted-foreground min-w-0 truncate px-1 text-xs transition-opacity duration-150 motion-reduce:transition-none",
              value || focused ? "opacity-100" : "opacity-0",
            )}
          >
            {hint}
          </span>
        )}
        <Button
          aria-label={submitLabel}
          className="ms-auto rounded-full"
          disabled={!value.trim()}
          size="icon-sm"
          type="submit"
        >
          <ArrowUpIcon aria-hidden className="size-4" />
        </Button>
      </div>

      <Popover
        onOpenChange={next => {
          if (!next) prompt.dismiss();
        }}
        open={open}
      >
        <PopoverContent
          align="start"
          alignOffset={-6}
          anchor={anchor}
          aria-hidden={!open}
          className="w-66 gap-0 overflow-hidden p-0"
          finalFocus={false}
          initialFocus={false}
          role="presentation"
          side="bottom"
          sideOffset={6}
        >
          <SuggestionList
            emptyLabel={emptyLabel}
            label={label}
            list={open ? list : lastList}
          />
          {keyLabels && (
            <div
              aria-hidden
              className="text-muted-foreground bg-muted/40 flex items-center gap-3 border-t px-3 py-1.5 text-xs pointer-coarse:hidden"
            >
              <span className="flex items-center gap-1">
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd> {keyLabels.move}
              </span>
              <span className="flex items-center gap-1">
                <Kbd>↵</Kbd> {keyLabels.pick}
              </span>
              <span className="flex items-center gap-1">
                <Kbd>esc</Kbd> {keyLabels.close}
              </span>
            </div>
          )}
        </PopoverContent>
      </Popover>
    </form>
  );
};
