import {
  CheckIcon,
  PencilIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";
import { RevealPanel } from "@/components/reveal-panel";

import { Button } from "./button";
import { FEEDBACK_TONE_TEXT } from "./feedback-tone";
import { SaveStatus } from "./save-status";

const SAVED_MS = 2000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

/** A single value that turns into a field where it stands. */
export interface InlineEditProps {
  /** Line up the value and the field in the middle, for a centered title. */
  align?: "center" | "start";
  /**
   * Custom read view, such as a heading. Gets the value to show, which is
   * already the new one while it saves. Defaults to the plain value.
   */
  children?: (value: string) => React.ReactNode;
  /**
   * Set the type size and weight here, not on `children`: the field inherits
   * them, so the text doesn't move when it opens.
   */
  className?: string;
  /** Keyboard shown on touch devices. `type="email"` sets its own. */
  inputMode?: "decimal" | "numeric" | "text" | "url";
  /** Accessible name of the value button and the field, such as "Edit email". */
  label: string;
  /** Minimum number of characters after trimming. Defaults to one. */
  minLength?: number;
  /** Native field name. */
  name?: string;
  /**
   * Update `value` and return true. Return a message to refuse the value and
   * show why below the field, or false to keep the draft without a message,
   * such as after a cancelled confirmation. While a promise runs, the new
   * value shows with a small Saving status.
   */
  onSave: (next: string) => boolean | Promise<boolean | string> | string;
  /** Show the value without editing controls. */
  readOnly?: boolean;
  /**
   * Save when focus leaves the field. Set it to false for a value that needs a
   * deliberate save: the draft then stays open, with Save and Cancel below.
   */
  saveOnBlur?: boolean;
  /** `email` also checks for a full address. Defaults to text. */
  type?: "email" | "text";
  /** Last committed value. */
  value: string;
}

/**
 * Edit one required value in place. A click or Enter opens it, Enter saves and
 * Escape puts the old value back. The field keeps the text's size, position
 * and line breaks. A refused save opens it again with the draft.
 *
 * @example
 * <InlineEdit label="Edit title" value={title} onSave={saveTitle} />
 */
export const InlineEdit = ({
  align = "start",
  children,
  className,
  inputMode,
  label,
  minLength = 1,
  name,
  onSave,
  readOnly = false,
  saveOnBlur = true,
  type = "text",
  value,
}: InlineEditProps) => {
  const t = useTranslations("core.global");
  const id = React.useId();
  const [draft, setDraft] = React.useState<null | string>(null);
  const [error, setError] = React.useState<null | string>(null);
  const [save, setSave] = React.useState<null | {
    from: string;
    next: string;
    state: "saved" | "saving";
  }>(null);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const fieldRef = React.useRef<HTMLTextAreaElement>(null);
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const focusOnToggle = React.useRef<"none" | "select" | "take">("none");

  const isEditing = draft !== null && !readOnly;
  const isSaving = save?.state === "saving";
  const isCentered = align === "center";
  // Until the parent passes the new value on, keep the old one from flashing.
  const shown = save && save.from === value ? save.next : value;

  React.useLayoutEffect(() => {
    const focus = focusOnToggle.current;
    focusOnToggle.current = "none";
    if (focus === "none") return;
    if (!isEditing) {
      buttonRef.current?.focus({ preventScroll: true });

      return;
    }
    const field = fieldRef.current;
    field?.focus({ preventScroll: true });
    if (focus === "select") field?.select();
    else field?.setSelectionRange(field.value.length, field.value.length);
  }, [isEditing]);

  React.useEffect(() => {
    if (save?.state !== "saved") return;
    const timer = window.setTimeout(() => {
      setSave(null);
    }, SAVED_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [save]);

  const close = (returnFocus: boolean) => {
    focusOnToggle.current = returnFocus ? "take" : "none";
    setDraft(null);
    setError(null);
  };

  const reopen = (message: null | string) => {
    const active = document.activeElement;
    // Someone who has moved on to another field keeps their focus.
    if (active === document.body || rootRef.current?.contains(active)) {
      focusOnToggle.current = "take";
    }
    setSave(null);
    setDraft(draft);
    setError(message);
  };

  const submit = async (returnFocus: boolean) => {
    if (draft === null) return;
    const next = draft.trim();
    if (next === value) {
      close(returnFocus);

      return;
    }
    if (!next || next.length < minLength) {
      setError(
        next
          ? t("errors.field_min_length", { min: minLength })
          : t("errors.field_required"),
      );

      return;
    }
    if (type === "email" && !EMAIL.test(next)) {
      setError(t("inline_edit.email"));

      return;
    }

    const failure = t("errors.internal_server_error");
    let result: ReturnType<typeof onSave>;
    try {
      result = onSave(next);
    } catch {
      result = failure;
    }

    if (typeof result === "object") {
      setSave({ from: value, next, state: "saving" });
      close(returnFocus);
      const outcome = await result.catch(() => failure);
      if (outcome === true) setSave({ from: value, next, state: "saved" });
      else reopen(outcome || null);
    } else if (result === true) {
      close(returnFocus);
      setSave({ from: value, next, state: "saved" });
    } else {
      setError(result || null);
    }
  };

  const status = save && !isEditing ? save.state : null;
  const fitted = (text: string) => (
    <span className="@max-[4.5rem]/slot:sr-only">{text}</span>
  );

  return (
    <div
      className={cn(
        "group/inline-edit w-full min-w-0 text-sm",
        isCentered && "text-center",
        className,
      )}
      data-slot="inline-edit"
      onBlur={event => {
        if (
          !isEditing ||
          event.currentTarget.contains(event.relatedTarget) ||
          // Switching windows leaves the field focused in its page.
          document.activeElement === fieldRef.current
        ) {
          return;
        }
        if (saveOnBlur) void submit(false);
        else if (draft.trim() === value) close(false);
      }}
      onKeyDown={event => {
        if (
          !isEditing ||
          event.key !== "Escape" ||
          event.nativeEvent.isComposing
        ) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        close(true);
      }}
      ref={rootRef}
    >
      {/* iOS zooms into fields under 16px, so touch text is never smaller. */}
      <div className="relative pointer-coarse:text-[max(1em,1rem)]">
        {readOnly ? null : (
          <span
            aria-hidden
            className={cn(
              "ease-fluid absolute -inset-x-2 -inset-y-1.5 rounded-md border border-transparent transition-[background-color,border-color] duration-150 motion-reduce:transition-none",
              isEditing
                ? "bg-card border-input group-focus-within/inline-edit:border-ring group-focus-within/inline-edit:outline-ring dark:bg-input/30 shadow-xs group-focus-within/inline-edit:outline-1"
                : "group-hover/inline-edit:bg-foreground/5",
              error !== null &&
                "border-destructive! bg-destructive-soft outline-destructive! dark:bg-destructive-soft",
            )}
          />
        )}

        <div
          aria-hidden={isEditing || undefined}
          className={cn("relative flex items-center", isEditing && "invisible")}
        >
          {isCentered ? <span className="min-w-6 flex-1" /> : null}
          <div className="min-w-0 wrap-anywhere whitespace-pre-wrap">
            {isEditing ? draft || " " : (children?.(shown) ?? shown)}
          </div>
          <span className="@container/slot relative grid min-w-6 flex-1 items-center *:col-start-1 *:row-start-1">
            {readOnly ? null : (
              <PencilIcon
                aria-hidden
                className={cn(
                  "text-muted-foreground ease-fluid ms-2 size-4 opacity-0 transition-opacity duration-150 group-hover/inline-edit:opacity-100 group-has-focus-visible/inline-edit:opacity-100 motion-reduce:transition-none pointer-coarse:opacity-100",
                  (isEditing || status !== null) && "opacity-0!",
                )}
                weight="duotone"
              />
            )}
            <MotionFeatures>
              <AnimatePresence initial={false}>
                {status ? (
                  <m.span
                    animate={{ opacity: 1 }}
                    aria-hidden
                    className="flex justify-end"
                    exit={{ opacity: 0, transition: { duration: 0.15 } }}
                    initial={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                  >
                    <SaveStatus
                      className="font-normal"
                      labels={{
                        saved: fitted(t("inline_edit.saved")),
                        saving: fitted(t("inline_edit.saving")),
                      }}
                      state={status}
                    />
                  </m.span>
                ) : null}
              </AnimatePresence>
            </MotionFeatures>
          </span>
        </div>

        {isEditing ? (
          <textarea
            aria-describedby={error === null ? undefined : `${id}-error`}
            aria-invalid={error !== null || undefined}
            aria-label={label}
            aria-required
            autoCapitalize={type === "email" ? "none" : undefined}
            autoComplete="off"
            className={cn(
              "absolute -inset-x-2 -inset-y-1.5 resize-none overflow-hidden bg-transparent py-1.5 wrap-anywhere outline-none",
              isCentered ? "px-8 text-center" : "ps-2 pe-8",
            )}
            enterKeyHint="done"
            inputMode={type === "email" ? "email" : inputMode}
            name={name}
            onChange={event => {
              setDraft(event.target.value.replace(/\s*\n\s*/gu, " "));
              setError(null);
            }}
            onKeyDown={event => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing) {
                return;
              }
              event.preventDefault();
              void submit(true);
            }}
            ref={fieldRef}
            rows={1}
            spellCheck={type === "email" ? false : undefined}
            value={draft}
          />
        ) : readOnly ? null : (
          <button
            aria-disabled={isSaving || undefined}
            aria-label={label}
            className="focus-visible:outline-ring absolute -inset-x-2 -inset-y-1.5 cursor-text rounded-md focus-visible:outline-2 pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-1.5"
            onClick={() => {
              if (isSaving) return;
              focusOnToggle.current = "select";
              setSave(null);
              setDraft(shown);
            }}
            ref={buttonRef}
            type="button"
          />
        )}
      </div>

      <RevealPanel
        className="overflow-clip"
        id={`${id}-error`}
        open={isEditing && error !== null}
      >
        <p
          className={cn(
            "flex gap-1.5 pt-3 text-start text-sm leading-relaxed font-normal text-pretty",
            isCentered && "justify-center",
            FEEDBACK_TONE_TEXT.destructive,
          )}
          role="alert"
        >
          <WarningCircleIcon
            aria-hidden
            className="mt-0.75 size-4 shrink-0"
            weight="duotone"
          />
          {error}
        </p>
      </RevealPanel>

      <RevealPanel
        className="-mx-2 overflow-clip px-2"
        id={`${id}-actions`}
        open={isEditing}
      >
        <div
          className={cn(
            "gap-2 pt-3.5 pb-2",
            isCentered ? "justify-center" : "justify-end",
            // Touch keyboards have no Escape, so leaving needs a button there.
            saveOnBlur ? "hidden pointer-coarse:flex" : "flex",
          )}
        >
          <Button
            onClick={() => {
              close(true);
            }}
            // Keeps focus in the field: a blur would save before the click.
            onMouseDown={event => {
              event.preventDefault();
            }}
            size="sm"
            type="button"
            variant="ghost"
          >
            {t("cancel")}
          </Button>
          <Button
            onClick={() => {
              void submit(true);
            }}
            onMouseDown={event => {
              event.preventDefault();
            }}
            size="sm"
            type="button"
          >
            <CheckIcon aria-hidden />
            {t("save")}
          </Button>
        </div>
      </RevealPanel>

      <span className="sr-only" role="status">
        {status === "saved" ? t("inline_edit.saved") : null}
      </span>
    </div>
  );
};
