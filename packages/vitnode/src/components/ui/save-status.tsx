import {
  CheckCircleIcon,
  NotePencilIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";

import { FEEDBACK_TONE_TEXT } from "./feedback-tone";
import { Spinner } from "./spinner";
import { TooltipWithContent } from "./tooltip";

type SaveState = "draft" | "failed" | "saved" | "saving";

const indicators = {
  draft: <NotePencilIcon aria-hidden className="text-warn" weight="duotone" />,
  failed: <WarningCircleIcon aria-hidden weight="duotone" />,
  saved: (
    <CheckCircleIcon aria-hidden className="text-success" weight="duotone" />
  ),
  saving: <Spinner aria-hidden className="motion-reduce:animate-none" />,
} satisfies Record<SaveState, React.ReactNode>;

/**
 * Announces the latest save result in a single polite live region.
 * Keep retry and discard controls outside the status.
 *
 * @example
 * <SaveStatus state="draft" hint="Only editors can see this draft.">
 *   Draft saved
 * </SaveStatus>
 */
export function SaveStatus({
  children,
  className,
  hint,
  state,
}: {
  /** Localized status text, optionally including a time element. */
  children: React.ReactNode;
  /** Extra classes for the live region. */
  className?: string;
  /** Optional context shown on hover or keyboard focus. */
  hint?: string;
  /** Use draft for changes saved separately from the published version. */
  state: SaveState;
}) {
  const label = (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-1.5 [&>svg]:size-4 [&>svg]:shrink-0",
        hint &&
          "focus-visible:ring-ring/50 rounded-sm outline-none focus-visible:ring-3",
      )}
      tabIndex={hint ? 0 : undefined}
    >
      {indicators[state]}
      {children}
    </span>
  );

  return (
    <span
      className={cn(
        "text-muted-foreground inline-flex min-w-0 text-sm leading-relaxed wrap-anywhere",
        state === "draft" && "text-foreground font-medium",
        state === "failed" && FEEDBACK_TONE_TEXT.destructive,
        className,
      )}
      data-slot="save-status"
      data-state={state}
      role="status"
    >
      {hint ? (
        <TooltipWithContent text={hint}>{label}</TooltipWithContent>
      ) : (
        label
      )}
    </span>
  );
}
