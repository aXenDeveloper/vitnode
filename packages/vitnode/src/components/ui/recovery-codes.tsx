import { CheckIcon, DownloadIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

import { saveBlob } from "@/lib/save-blob";

import { Button } from "./button";
import { Checkbox } from "./checkbox";
import { CopyButton } from "./copy-button";

interface CodeSet {
  /** Keep this array stable and replace it when new codes are issued. */
  codes: readonly string[];
  /** Additional classes on the outer container. */
  className?: string;
}

/** Labels and completion behavior for {@link RecoveryCodes}. */
export interface RecoveryCodesProps extends CodeSet {
  /** Optional instructions above the list. */
  description?: string;
  /** Accessible name of the code list. */
  listLabel: string;
  /** Acknowledgement beside the checkbox. */
  savedLabel: string;
  /** Completion button text. */
  doneLabel: string;
  /** Locks the acknowledgement while leaving the screen. */
  isLeaving?: boolean;
  /** Called after the member confirms they saved this set. */
  onDone: () => void;
}

/**
 * Displays one set of recovery codes in reading order. Mount only after issuing
 * codes and clear the parent state on completion. An empty set renders nothing.
 *
 * @example
 * <RecoveryCodes codes={codes} listLabel="Recovery codes" savedLabel="I saved my codes" doneLabel="Done" onDone={close} />
 */
export const RecoveryCodes = ({
  className,
  codes,
  description,
  doneLabel,
  isLeaving,
  listLabel,
  onDone,
  savedLabel,
}: RecoveryCodesProps) => {
  const savedId = React.useId();
  const [saved, setSaved] = React.useState<readonly string[] | null>(null);

  // Discard the previous acknowledgement as soon as the set changes.
  if (saved && saved !== codes) setSaved(null);
  if (!codes.length) return null;

  return (
    <div
      className={cn("@container flex min-w-0 flex-col gap-4", className)}
      data-slot="recovery-codes"
    >
      {description ? (
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {description}
        </p>
      ) : null}
      <ol
        aria-label={listLabel}
        className="bg-border grid grid-cols-1 gap-px overflow-hidden rounded-lg border @2xs:grid-cols-2"
      >
        {codes.map((code, index) => (
          <li
            className="bg-muted text-foreground flex min-w-0 items-center justify-center gap-2 px-2 py-2"
            key={code}
          >
            <span
              aria-hidden="true"
              className="text-muted-foreground text-xs tabular-nums select-none"
            >
              {String(index + 1).padStart(2, "0")}
            </span>
            <code
              className="min-w-0 font-mono text-sm font-medium wrap-anywhere tabular-nums select-all"
              dir="ltr"
              translate="no"
            >
              {code}
            </code>
          </li>
        ))}
      </ol>
      <div className="flex items-start gap-3 text-sm leading-relaxed">
        <Checkbox
          id={savedId}
          checked={saved === codes}
          className="mt-1"
          disabled={isLeaving}
          onCheckedChange={checked => {
            setSaved(checked ? codes : null);
          }}
        />
        <label htmlFor={savedId}>{savedLabel}</label>
      </div>
      <Button
        disabled={saved !== codes}
        isLoading={isLeaving}
        onClick={onDone}
        type="button"
      >
        <CheckIcon aria-hidden />
        {doneLabel}
      </Button>
    </div>
  );
};

/** Localized labels for the optional recovery code export controls. */
export interface RecoveryCodeActionsProps extends CodeSet {
  /** Clipboard action text. */
  copyLabel: string;
  /** Plain text download action text. */
  downloadLabel: string;
}

/**
 * Exports the codes only on request, one per line without the row numbers.
 * Place this in the footer alongside {@link RecoveryCodes}.
 */
export const RecoveryCodeActions = ({
  className,
  codes,
  copyLabel,
  downloadLabel,
}: RecoveryCodeActionsProps) => {
  if (!codes.length) return null;
  const text = `${codes.join("\n")}\n`;

  return (
    <div
      className={cn("flex flex-wrap justify-center gap-2", className)}
      data-slot="recovery-code-actions"
    >
      <CopyButton content={text} size="sm" variant="outline">
        {copyLabel}
      </CopyButton>
      <Button
        onClick={() => {
          saveBlob(
            new Blob([text], { type: "text/plain;charset=utf-8" }),
            "recovery-codes.txt",
          );
        }}
        size="sm"
        type="button"
        variant="outline"
      >
        <DownloadIcon aria-hidden weight="duotone" />
        {downloadLabel}
      </Button>
    </div>
  );
};
