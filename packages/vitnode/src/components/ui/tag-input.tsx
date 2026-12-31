import { XIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { AnimatePresence, useIsPresent } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

import { Button } from "./button";
import { FieldDescription, FieldError, FieldLabel } from "./field";
import { InputGroup, InputGroupAddon } from "./input-group-layout";
import { SlidingNumber } from "./sliding-number";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

/** Free-form values. The text being edited is separate from the committed list. */
export interface TagInputProps extends Pick<
  React.ComponentProps<"input">,
  | "aria-describedby"
  | "aria-invalid"
  | "aria-label"
  | "aria-labelledby"
  | "autoComplete"
  | "autoFocus"
  | "className"
  | "disabled"
  | "id"
  | "inputMode"
  | "name"
  | "placeholder"
  | "readOnly"
> {
  /** Show the first character of each tag in a circle. */
  avatar?: boolean;
  /** Initial unique tags when uncontrolled. */
  defaultValue?: readonly string[];
  /** External validation message. */
  error?: React.ReactNode;
  /** Help shown while there is no error. */
  hint?: React.ReactNode;
  /** Accessible name above the field. Omit when using an external label. */
  label?: React.ReactNode;
  /** Maximum number of tags. Also shows a counter inside the field. */
  max?: number;
  /** Transform each candidate before validation and duplicate detection. Defaults to trimming. */
  normalize?: (tag: string) => string;
  /** Called when focus leaves the entire field. */
  onBlur?: () => void;
  /** Called once for each change, including a whole pasted list. */
  onChange?: (tags: string[]) => void;
  /** Append the translated optional marker to the label. */
  optional?: boolean;
  /** Treat spaces as separators too. Leave off for multi-word labels. */
  splitOnSpace?: boolean;
  /** Return true to accept a tag or a translated error to leave it editable. */
  validate?: (tag: string) => string | true;
  /** Controlled unique tags, in display order. */
  value?: readonly string[];
}

const transition = {
  duration: 0.18,
  ease: [0.22, 1, 0.36, 1],
  layout: { duration: 0.2, ease: "easeInOut" },
} as const;

const TagChip = ({
  avatar,
  disabled,
  index,
  onRemove,
  readOnly,
  reduced,
  ref,
  tag,
}: Pick<TagInputProps, "avatar" | "disabled" | "readOnly"> & {
  index: number;
  onRemove: () => void;
  reduced: boolean;
  ref?: React.Ref<HTMLSpanElement>;
  tag: string;
}) => {
  const t = useTranslations("core.global");
  const present = useIsPresent();
  const remove = t("remove_named", { name: tag });
  const hidden = reduced ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 3 };

  return (
    <m.span
      animate={{ opacity: 1, scale: 1, y: 0 }}
      className={cn(
        "bg-muted text-foreground ring-border has-focus-visible:ring-ring flex h-6 max-w-full min-w-0 items-center gap-1 rounded-sm ps-2 pe-0.5 text-sm ring-1 ring-inset has-focus-visible:ring-2 pointer-coarse:h-11",
        avatar && "ps-0.5",
        readOnly && "pe-2",
      )}
      data-slot="tag-input-chip"
      data-tag-index={index}
      exit={{ ...hidden, transition: { duration: 0.15 } }}
      inert={!present || undefined}
      initial={hidden}
      layout={reduced ? false : "position"}
      ref={ref}
      transition={transition}
    >
      {avatar && (
        <span
          aria-hidden
          className="bg-card text-card-foreground flex size-5 shrink-0 items-center justify-center rounded-full text-xs uppercase"
        >
          {Array.from(tag)[0]}
        </span>
      )}
      <span className="truncate" title={tag}>
        {tag}
      </span>
      {!readOnly && (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label={remove}
                className="size-5 rounded-sm focus-visible:outline-none pointer-coarse:size-11"
                disabled={disabled}
                onClick={onRemove}
                onMouseDown={event => event.preventDefault()}
                size="icon-xs"
                tabIndex={-1}
                type="button"
                variant="ghost"
              />
            }
          >
            <XIcon aria-hidden className="pointer-coarse:size-4" />
          </TooltipTrigger>
          <TooltipContent>{remove}</TooltipContent>
        </Tooltip>
      )}
    </m.span>
  );
};

const TagInputLabel = ({
  children,
  htmlFor,
  optional,
}: Pick<TagInputProps, "optional"> & {
  children: React.ReactNode;
  htmlFor: string;
}) => {
  const t = useTranslations("core.global");

  return (
    <FieldLabel className="mb-2" htmlFor={htmlFor}>
      {children}
      {optional && (
        <span className="text-muted-foreground text-xs">{t("optional")}</span>
      )}
    </FieldLabel>
  );
};

type FeedbackProps = Pick<TagInputProps, "error" | "hint"> & {
  errorId: string;
  hintId: string;
};

/** The caller's description, then whichever of the error and hint is shown. */
const descriptionIds = ({
  describedBy,
  error,
  errorId,
  hint,
  hintId,
}: FeedbackProps & { describedBy: string | undefined }) =>
  [describedBy, error ? errorId : hint ? hintId : undefined]
    .filter(Boolean)
    .join(" ") || undefined;

/** The error, or the hint while there is none. */
const TagInputFeedback = ({ error, errorId, hint, hintId }: FeedbackProps) => (
  <>
    {!!hint && !error && (
      <FieldDescription className="pt-2" id={hintId}>
        {hint}
      </FieldDescription>
    )}
    <FieldError id={errorId}>{error}</FieldError>
  </>
);

const trim = (tag: string) => tag.trim();

/**
 * Edits a list of strings with removable chips. Enter, comma, blur and pasted
 * lists commit the draft. Named fields submit one hidden input per tag.
 * Requires the core.global messages.
 *
 * @example
 * <TagInput label="Topics" max={5} onChange={setTopics} value={topics} />
 */
export const TagInput = ({
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  avatar,
  className,
  defaultValue = [],
  disabled,
  error,
  hint,
  id,
  label,
  max,
  name,
  normalize = trim,
  onBlur,
  onChange,
  optional,
  placeholder,
  readOnly,
  splitOnSpace,
  validate,
  value,
  ...props
}: TagInputProps) => {
  const t = useTranslations("core.global");
  const uid = React.useId();
  const fieldId = id ?? uid;
  const input = React.useRef<HTMLInputElement>(null);
  const reduced = useReducedMotion();
  const [uncontrolled, setUncontrolled] = React.useState(defaultValue);
  const [draft, setDraft] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const tags = value ?? uncontrolled;
  const separator = splitOnSpace ? /[,;\s]+/u : /[,;\r\n\t]+/u;
  const feedback = message || error;
  const errorId = `${uid}-error`;
  const hintId = `${uid}-hint`;

  // Keep the editor in view when a paste wraps beyond the last visible row.
  React.useLayoutEffect(() => {
    const list = input.current?.parentElement;
    if (list && document.activeElement === input.current)
      list.scrollTop = list.scrollHeight;
  }, [tags.length]);

  const change = (next: string[]) => {
    if (value === undefined) setUncontrolled(next);
    onChange?.(next);
  };

  const remove = (tag: string) => {
    if (readOnly || disabled) return;
    input.current?.focus();
    change(tags.filter(item => item !== tag));
    setMessage("");
    setNotice(t("tag_input.removed", { tag }));
  };

  const chipAt = (index: number) =>
    input.current?.parentElement?.querySelectorAll<HTMLElement>(
      "[data-slot=tag-input-chip]:not([inert])",
    )[index];

  const commit = (text: string, remainder = "") => {
    if (disabled || readOnly) return;
    const known = new Set(tags);
    const added: string[] = [];
    const rejected: string[] = [];
    let failure = "";
    let duplicate = "";
    for (const raw of text.split(separator)) {
      if (!raw.trim()) continue;
      const tag = normalize(raw);
      if (!tag) continue;
      if (known.has(tag)) {
        duplicate ||= tag;
        continue;
      }
      const result =
        max !== undefined && known.size >= max
          ? t("tag_input.limit", { max })
          : (validate?.(tag) ?? true);
      if (result !== true) {
        failure ||= result;
        rejected.push(raw.trim());
        continue;
      }
      known.add(tag);
      added.push(tag);
    }

    if (added.length) change([...tags, ...added]);
    if (duplicate) {
      chipAt(tags.indexOf(duplicate))?.animate?.(
        [{ opacity: 1 }, { opacity: 0.45 }, { opacity: 1 }],
        { duration: 200 },
      );
    }
    if (remainder.trim()) rejected.push(remainder.trimStart());
    setDraft(rejected.join(", "));
    setMessage(failure);
    setNotice(
      [
        added.length ? t("tag_input.added", { tags: added.join(", ") }) : "",
        duplicate ? t("tag_input.duplicate", { tag: duplicate }) : "",
      ]
        .filter(Boolean)
        .join(" "),
    );
  };

  const handleKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled || readOnly || event.nativeEvent.isComposing) return;
    const { key } = event;
    const editor = input.current;
    if (!editor || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target !== editor) {
      const button = (event.target as HTMLElement).closest("button");
      if (!button) return;
      const index = Number(
        button.closest<HTMLElement>("[data-tag-index]")?.dataset.tagIndex,
      );
      if (key === "Backspace" || key === "Delete") {
        event.preventDefault();
        remove(tags[index]);
      } else if (key === "ArrowLeft" || key === "ArrowRight") {
        event.preventDefault();
        const next = index + (key === "ArrowLeft" ? -1 : 1);
        if (next === tags.length) editor.focus();
        else chipAt(next)?.querySelector("button")?.focus();
      } else if (key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        editor.focus();
      }
      return;
    }
    if (key === "Escape" && draft) {
      event.preventDefault();
      event.stopPropagation();
      setDraft("");
      setMessage("");
    } else if (
      tags.length &&
      !event.shiftKey &&
      ((key === "Backspace" && !draft) ||
        (key === "ArrowLeft" &&
          editor.selectionStart === 0 &&
          editor.selectionEnd === 0))
    ) {
      event.preventDefault();
      chipAt(tags.length - 1)
        ?.querySelector("button")
        ?.focus();
    } else if (
      key === "Enter" ||
      key === "," ||
      key === ";" ||
      (splitOnSpace && key === " ")
    ) {
      event.preventDefault();
      commit(draft);
    }
  };

  return (
    <div className={cn("min-w-0", className)} data-slot="tag-input">
      {!!label && (
        <TagInputLabel htmlFor={fieldId} optional={optional}>
          {label}
        </TagInputLabel>
      )}
      <InputGroup
        className="h-auto min-h-10 cursor-text gap-2 py-1 ps-1.5 has-disabled:cursor-not-allowed"
        onBlur={event => {
          if (event.currentTarget.contains(event.relatedTarget)) return;
          if (draft) commit(draft);
          onBlur?.();
        }}
        onClick={event => {
          if (!(event.target as HTMLElement).closest("button"))
            input.current?.focus();
        }}
        onKeyDown={handleKey}
      >
        <MotionFeatures withLayoutAndDrag>
          <m.div
            className="relative flex max-h-40 min-w-0 flex-1 flex-wrap items-center gap-1 overflow-y-auto overscroll-contain pe-1.5 pointer-coarse:max-h-60"
            layoutScroll
          >
            <AnimatePresence initial={false} mode="popLayout">
              {tags.map((tag, index) => (
                <TagChip
                  avatar={avatar}
                  disabled={disabled}
                  index={index}
                  key={tag}
                  onRemove={() => remove(tag)}
                  readOnly={readOnly}
                  reduced={reduced}
                  tag={tag}
                />
              ))}
            </AnimatePresence>
            <m.input
              {...props}
              aria-describedby={descriptionIds({
                describedBy,
                error: feedback,
                errorId,
                hint,
                hintId,
              })}
              aria-invalid={!!feedback || invalid}
              className="placeholder:text-muted-foreground h-7 min-w-0 flex-[1_1_6rem] bg-transparent px-1.5 text-base outline-none disabled:cursor-not-allowed pointer-fine:text-sm"
              data-slot="input-group-control"
              disabled={disabled}
              id={fieldId}
              layout={reduced ? false : "position"}
              onChange={event => {
                const text = event.currentTarget.value;
                // Phone keyboards can insert a separator without a keydown.
                if (
                  !(event.nativeEvent as InputEvent).isComposing &&
                  // Deleting inside rejected tags leaves their separators.
                  text.length > draft.length &&
                  separator.test(text)
                ) {
                  const parts = text.split(separator);
                  const last = parts.pop();
                  commit(parts.join(","), last);
                  return;
                }
                setDraft(text);
                setMessage("");
                setNotice("");
              }}
              onPaste={event => {
                if (disabled || readOnly) return;
                const text = event.clipboardData.getData("text");
                if (!separator.test(text)) return;
                event.preventDefault();
                const { selectionStart, selectionEnd } = event.currentTarget;
                commit(
                  [
                    draft.slice(0, selectionStart ?? draft.length),
                    text,
                    draft.slice(selectionEnd ?? draft.length),
                  ].join(","),
                );
              }}
              placeholder={
                readOnly
                  ? undefined
                  : (placeholder ??
                    t(tags.length ? "tag_input.more" : "tag_input.add"))
              }
              readOnly={readOnly}
              ref={input}
              transition={transition}
              type="text"
              value={draft}
            />
          </m.div>
        </MotionFeatures>
        {max !== undefined && (
          <InputGroupAddon align="inline-end" className="text-xs tabular-nums">
            <span>
              <SlidingNumber value={tags.length} />/{max}
            </span>
          </InputGroupAddon>
        )}
      </InputGroup>
      {name &&
        tags.map(tag => (
          <input
            disabled={disabled}
            key={tag}
            name={name}
            type="hidden"
            value={tag}
          />
        ))}
      <span aria-live="polite" className="sr-only">
        {notice}
      </span>
      <TagInputFeedback
        error={feedback}
        errorId={errorId}
        hint={hint}
        hintId={hintId}
      />
    </div>
  );
};
