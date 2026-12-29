import { ArrowBendDownLeftIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

/** One suggestion. Only the trigger and visible label are inserted into the prompt. */
export interface PromptSuggestion {
  icon?: React.ReactNode;
  keywords?: string;
  label: string;
  trigger: "@" | "/";
}

interface MentionPromptProps {
  /** Optional action list shown when no trigger is being completed. */
  children?: React.ReactNode;
  emptyLabel: string;
  fallbackActiveId?: string;
  fallbackListId?: string;
  icon?: React.ReactNode;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  label: string;
  onFocus?: () => void;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  onSubmit: () => void;
  onValueChange: (value: string) => void;
  placeholder?: string;
  suggestions: readonly PromptSuggestion[];
  value: string;
}

const token = ({ label, trigger }: PromptSuggestion) => trigger + label;

// Paint only behind the native input. Editing, selection, clipboard and IME
// stay native and the value contains no markup or member metadata.
const highlights = (
  value: string,
  suggestions: readonly PromptSuggestion[],
) => {
  const tokens = suggestions.map(token).sort((a, b) => b.length - a.length);
  const parts: React.ReactNode[] = [];
  let from = 0;
  for (const match of value.matchAll(/(?:^|\s)[@/]/gu)) {
    const start = match.index + match[0].length - 1;
    if (start < from) continue;
    const text = tokens.find(
      candidate =>
        value.startsWith(candidate, start) &&
        /^(?:\s|$)/u.test(value.slice(start + candidate.length)),
    );
    if (!text) continue;
    parts.push(
      value.slice(from, start),
      <span
        className="bg-primary/15 ring-primary/15 rounded-sm ring-2"
        key={start}
      >
        {text}
      </span>,
    );
    from = start + text.length;
  }

  return parts;
};

/** A controlled, plain-text prompt. Enter completes a suggestion before submitting. */
export const MentionPrompt = ({
  children,
  emptyLabel,
  fallbackActiveId,
  fallbackListId,
  icon,
  inputRef,
  label,
  onFocus,
  onKeyDown,
  onSubmit,
  onValueChange,
  placeholder,
  suggestions,
  value,
}: MentionPromptProps) => {
  const id = React.useId();
  const localRef = React.useRef<HTMLInputElement>(null);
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

  const complete = (item: PromptSuggestion) => {
    if (!match) return;
    const before = value.slice(0, end - match[2].length - 1);
    const after = value.slice(end).replace(/^[\p{L}\p{M}\p{N}_-]*/u, "");
    const prefix = before + token(item) + (/^\s/u.test(after) ? "" : " ");
    const position = prefix.length + Number(/^\s/u.test(after));
    pendingCaret.current = position;
    setCaret(position);
    setActive(0);
    onValueChange(prefix + after);
    input.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <form
        className="flex items-center gap-2.5 px-3.5"
        onSubmit={event => {
          // A portal may be nested inside a second form in the React tree.
          event.preventDefault();
          event.stopPropagation();
          if (composing) return;
          if (!open) onSubmit();
          else if (current) complete(current);
        }}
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
              {highlights(value, suggestions)}
            </div>
          </div>
          <input
            aria-activedescendant={
              open ? current && optionId(index) : fallbackActiveId
            }
            aria-autocomplete="list"
            aria-controls={open ? id : fallbackListId}
            aria-expanded={open || !!fallbackListId}
            aria-label={label}
            autoComplete="off"
            className="placeholder:text-muted-foreground relative h-12 w-full bg-transparent outline-none"
            onChange={event => {
              setCaret(event.currentTarget.selectionStart);
              setDismissed(false);
              setActive(0);
              onValueChange(event.currentTarget.value);
            }}
            onCompositionEnd={() => setComposing(false)}
            onCompositionStart={() => setComposing(true)}
            onFocus={onFocus}
            onKeyDown={event => {
              if (
                composing ||
                event.nativeEvent.isComposing ||
                event.key === "Process"
              ) {
                event.stopPropagation();

                return;
              }
              if (!open) {
                onKeyDown?.(event);

                return;
              }
              if (
                !["ArrowDown", "ArrowUp", "Escape", "Enter"].includes(event.key)
              )
                return;
              event.preventDefault();
              event.stopPropagation();
              if (event.key === "Escape") setDismissed(true);
              else if (event.key === "Enter") {
                if (current) complete(current);
              } else if (results.length) {
                const step = event.key === "ArrowDown" ? 1 : -1;
                const next = (index + step + results.length) % results.length;
                setActive(next);
                document
                  .getElementById(optionId(next))
                  ?.scrollIntoView({ block: "nearest" });
              }
            }}
            onScroll={event => {
              if (mirror.current)
                mirror.current.scrollLeft = event.currentTarget.scrollLeft;
            }}
            onSelect={event => {
              const { selectionEnd, selectionStart } = event.currentTarget;
              if (selectionStart !== caret || selectionStart !== selectionEnd) {
                setDismissed(selectionStart !== selectionEnd);
                setActive(0);
              }
              setCaret(selectionStart);
            }}
            placeholder={placeholder}
            ref={input}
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
        <div
          aria-label={label}
          className="max-h-64 overflow-y-auto overscroll-contain border-t p-1.5"
          id={id}
          role="listbox"
        >
          {!current && (
            <p className="text-muted-foreground p-2 text-sm" role="status">
              {emptyLabel}
            </p>
          )}
          {results.map((item, position) => (
            <div
              aria-selected={position === index}
              className={cn(
                "flex h-10 cursor-default items-center gap-2.5 rounded-md px-2.5 text-sm select-none",
                position === index && "bg-accent text-accent-foreground",
              )}
              id={optionId(position)}
              key={token(item)}
              onClick={() => complete(item)}
              onMouseDown={event => event.preventDefault()}
              onMouseMove={() => setActive(position)}
              role="option"
            >
              <span
                aria-hidden
                className="text-muted-foreground flex size-5 items-center justify-center [&_svg]:size-4"
              >
                {item.icon ?? item.trigger}
              </span>
              <span className="min-w-0 flex-1 truncate">{token(item)}</span>
              {position === index && (
                <ArrowBendDownLeftIcon
                  aria-hidden
                  className="text-muted-foreground size-3.5"
                />
              )}
            </div>
          ))}
        </div>
      ) : (
        children
      )}
    </>
  );
};
