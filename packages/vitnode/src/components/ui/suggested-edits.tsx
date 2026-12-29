import { CheckIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

type Version = "original" | "result";

export interface SuggestedEditsProps {
  className?: string;
  label: string;
  onValueChange: (version: Version) => void;
  original: string;
  originalLabel: string;
  result: string;
  resultLabel: string;
  value: Version;
}

// Keep matching context on either side of the edit. A single changed span
// keeps comparison linear even when a whole selection has been rewritten.
const compare = (original: string, result: string) => {
  const tokens = (text: string) =>
    text.match(/[\p{L}\p{M}\p{N}]+|\s+|\S/gu) ?? [];
  const before = tokens(original);
  const after = tokens(result);
  const limit = Math.min(before.length, after.length);
  let start = 0;
  let end = 0;
  while (start < limit && before[start] === after[start]) start++;
  while (end < limit - start && before.at(-1 - end) === after.at(-1 - end)) {
    end++;
  }

  return {
    original: before.slice(start, before.length - end).join(""),
    prefix: before.slice(0, start).join(""),
    result: after.slice(start, after.length - end).join(""),
    suffix: before.slice(before.length - end).join(""),
  };
};

/** Select which plain-text version to preview. The caller owns applying the edit. */
export function SuggestedEdits({
  className,
  label,
  onValueChange,
  original,
  originalLabel,
  result,
  resultLabel,
  value,
}: SuggestedEditsProps) {
  const id = React.useId();
  const edit = React.useMemo(
    () => compare(original, result),
    [original, result],
  );

  return (
    <div
      aria-label={label}
      className={cn("grid min-w-0 gap-1.5", className)}
      data-slot="suggested-edits"
      role="group"
    >
      {(["original", "result"] as const).map(version => {
        const active = version === value;
        const isOriginal = version === "original";
        const description = `${id}-${version}`;

        return (
          <button
            aria-describedby={description}
            aria-label={isOriginal ? originalLabel : resultLabel}
            aria-pressed={active}
            className={cn(
              "focus-visible:ring-ring flex min-w-0 flex-col gap-1 rounded-lg border px-3 py-2 text-start text-sm transition-colors focus-visible:ring-2 focus-visible:ring-inset motion-reduce:transition-none",
              active ? "border-primary/50 bg-primary/5" : "hover:bg-muted/60",
            )}
            data-slot="suggested-edits-version"
            data-version={version}
            key={version}
            onClick={() => {
              if (!active) onValueChange(version);
            }}
            type="button"
          >
            <span
              className={cn(
                "flex w-full items-center justify-between gap-2 text-xs font-medium",
                active ? "text-primary" : "text-muted-foreground",
              )}
            >
              {isOriginal ? originalLabel : resultLabel}
              {active && (
                <CheckIcon
                  aria-hidden="true"
                  className="size-4"
                  weight="bold"
                />
              )}
            </span>
            <span
              className="w-full wrap-anywhere whitespace-pre-wrap"
              dir="auto"
              id={description}
            >
              {edit.prefix}
              {edit[version] &&
                (isOriginal ? (
                  <del className="bg-destructive-soft decoration-destructive rounded-sm">
                    {edit.original}
                  </del>
                ) : (
                  <ins className="bg-success-soft decoration-success rounded-sm underline-offset-2">
                    {edit.result}
                  </ins>
                ))}
              {edit.suffix}
              {!(isOriginal ? original : result) && "—"}
            </span>
          </button>
        );
      })}
    </div>
  );
}
