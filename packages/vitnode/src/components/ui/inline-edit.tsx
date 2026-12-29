import { CheckIcon, PencilIcon, XIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "./button";
import { Input } from "./input";
import { TooltipWithContent } from "./tooltip";

/** A controlled, single-line value with a temporary local draft. */
export interface InlineEditProps {
  /** Custom read view, such as a heading. Defaults to the plain value. */
  children?: React.ReactNode;
  /** Place a small pencil immediately after the value instead of at the row end. */
  inline?: boolean;
  /** Accessible name for the pencil and the input, such as "Edit email". */
  label: string;
  /** Minimum number of characters after trimming. Defaults to one. */
  minLength?: number;
  /** Native input name. */
  name?: string;
  /** Update value on success. Return false to keep the draft after a handled error or cancelled confirmation. */
  onSave: (next: string) => boolean | Promise<boolean | void> | void;
  /** Show the value without editing controls. */
  readOnly?: boolean;
  /** Native field type. Defaults to text. */
  type?: "email" | "text";
  /** Last committed value. */
  value: string;
}

/**
 * Edit one required value in place. Enter saves and Escape discards the draft.
 * Renders its own form while editing, so mount it outside other forms.
 * @example
 * <InlineEdit label="Edit title" value={title} onSave={setTitle} />
 */
export const InlineEdit = ({
  children,
  inline = false,
  label,
  minLength = 1,
  name,
  onSave,
  readOnly = false,
  type = "text",
  value,
}: InlineEditProps) => {
  const t = useTranslations("core.global");
  const [draft, setDraft] = React.useState<null | string>(null);
  const [failed, setFailed] = React.useState(false);
  const [isPending, startTransition] = React.useTransition();
  const returnFocus = React.useRef(false);

  const close = () => {
    returnFocus.current = true;
    setDraft(null);
    setFailed(false);
  };

  if (draft !== null && !readOnly) {
    const next = draft.trim();
    const tooShort = !next || next.length < minLength;

    return (
      <form
        className="flex w-full min-w-0 flex-col gap-1"
        data-slot="inline-edit"
        onKeyDown={event => {
          if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.stopPropagation();
          if (!isPending) close();
        }}
        onSubmit={event => {
          event.preventDefault();
          if (isPending || tooShort) return;
          if (next === value) {
            close();

            return;
          }

          setFailed(false);
          startTransition(async () => {
            try {
              if ((await onSave(next)) !== false) close();
            } catch {
              setFailed(true);
            }
          });
        }}
      >
        <div className="flex min-w-0 items-center gap-3">
          <Input
            aria-label={label}
            autoFocus
            className="min-w-0 flex-1"
            enterKeyHint="done"
            minLength={minLength}
            name={name}
            onChange={event => {
              setDraft(event.target.value);
              setFailed(false);
            }}
            readOnly={isPending}
            required
            type={type}
            value={draft}
          />
          <TooltipWithContent text={t("save")}>
            <Button
              aria-label={t("save")}
              disabled={tooShort}
              isLoading={isPending}
              size="icon-sm"
              type="submit"
            >
              <CheckIcon aria-hidden />
            </Button>
          </TooltipWithContent>
          <TooltipWithContent text={t("cancel")}>
            <Button
              aria-label={t("cancel")}
              disabled={isPending}
              onClick={close}
              size="icon-sm"
              type="button"
              variant="ghost"
            >
              <XIcon aria-hidden />
            </Button>
          </TooltipWithContent>
        </div>
        {failed && (
          <p className="text-destructive text-start text-sm" role="alert">
            {t("errors.internal_server_error")}
          </p>
        )}
      </form>
    );
  }

  return (
    <div
      className={
        inline
          ? "max-w-full text-balance wrap-anywhere"
          : "flex max-w-full min-w-0 items-center justify-between gap-2"
      }
      data-slot="inline-edit"
    >
      {children ?? <span className="wrap-anywhere">{value}</span>}
      {!readOnly && (
        <TooltipWithContent text={label}>
          <Button
            aria-label={label}
            className={inline ? "ms-1 align-middle" : undefined}
            onClick={() => {
              setDraft(value);
            }}
            ref={button => {
              if (!button || !returnFocus.current) return;
              returnFocus.current = false;
              button.focus();
            }}
            size={inline ? "icon-xs" : "icon-sm"}
            type="button"
            variant={inline ? "ghost" : "secondary"}
          >
            <PencilIcon aria-hidden weight="duotone" />
          </Button>
        </TooltipWithContent>
      )}
    </div>
  );
};
