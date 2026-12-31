import {
  CheckIcon,
  HandPalmIcon,
  ProhibitIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import React from "react";

import { MotionFeatures } from "@/components/motion-features";
import { ENTER_EASE } from "@/lib/motion";

import { AutoHeight } from "./auto-height";
import { Button } from "./button";
import { FEEDBACK_TONE_TEXT } from "./feedback-tone";
import { SlidingNumber } from "./sliding-number";
import { Switch } from "./switch";

/** One thing an agent may do. */
export interface AgentPermission {
  /** A duotone icon or a small logo. */
  icon?: React.ReactNode;
  id: string;
  label: string;
  /** A limit that still applies when granted, e.g. "Needs approval each time". */
  note?: string;
}

/** Permissions of one kind, such as reading or sending. */
export interface AgentPermissionGroup {
  id: string;
  label: string;
  permissions: readonly AgentPermission[];
}

export interface AgentPermissionsProps {
  className?: string;
  /** Locks the switches, for example after a decision. */
  disabled?: boolean;
  groups: readonly AgentPermissionGroup[];
  labels: {
    /** Counts the grants in a group, e.g. "2 of 3". `granted` rolls to its new value. */
    count: (granted: React.ReactNode, total: number) => React.ReactNode;
  };
  /** Receives every granted ID. Leave it out for a read-only summary. */
  onValueChange?: (granted: string[]) => void;
  /** IDs of the granted permissions. */
  value: readonly string[];
}

/**
 * Permissions an agent asks for, grouped by kind, with a switch each. The caller
 * owns persistence and enforcement. Place it in a `CardContent` and end the card
 * with {@link AgentPermissionsDecision}.
 *
 * @example
 * <AgentPermissions groups={groups} labels={{ count: (granted, total) => <>{granted} of {total}</> }} onValueChange={setGranted} value={granted} />
 */
export const AgentPermissions = ({
  className,
  disabled = false,
  groups,
  labels,
  onValueChange,
  value,
}: AgentPermissionsProps) => {
  const baseId = React.useId();
  const isLocked = disabled || !onValueChange;

  return (
    <div
      className={cn("flex min-w-0 flex-col gap-4 text-sm", className)}
      data-slot="agent-permissions"
    >
      {groups.map(group => (
        <div
          aria-labelledby={`${baseId}-${group.id}`}
          className="flex flex-col gap-1.5"
          key={group.id}
          role="group"
        >
          <div className="text-muted-foreground flex items-baseline justify-between gap-3 text-xs">
            <span className="font-medium" id={`${baseId}-${group.id}`}>
              {group.label}
            </span>
            <span className="tabular-nums">
              {labels.count(
                <SlidingNumber
                  value={
                    group.permissions.filter(({ id }) => value.includes(id))
                      .length
                  }
                />,
                group.permissions.length,
              )}
            </span>
          </div>
          <ul className="bg-muted/60 divide-y rounded-lg">
            {group.permissions.map(({ icon, id, label, note }) => {
              const isGranted = value.includes(id);
              const labelId = `${baseId}-${id}-label`;
              const noteId = `${baseId}-${id}-note`;

              return (
                <li key={id}>
                  {/* The whole row is the switch's label, so it toggles too. */}
                  <label
                    className={cn(
                      "flex min-h-11 items-center gap-3 px-3 py-2.5",
                      !isLocked && "cursor-pointer",
                    )}
                  >
                    {icon !== undefined && (
                      <span
                        aria-hidden
                        className={cn(
                          "text-muted-foreground flex size-4 shrink-0 items-center justify-center transition-colors duration-150 motion-reduce:transition-none [&_svg]:size-4",
                          isGranted && "text-foreground",
                        )}
                      >
                        {icon}
                      </span>
                    )}
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span
                        className={cn(
                          "text-muted-foreground font-medium text-pretty transition-colors duration-150 motion-reduce:transition-none",
                          isGranted && "text-foreground",
                        )}
                        id={labelId}
                      >
                        {label}
                      </span>
                      {note !== undefined && (
                        <span
                          className={cn(
                            "text-muted-foreground flex items-start gap-1 text-xs transition-colors duration-150 motion-reduce:transition-none",
                            isGranted && FEEDBACK_TONE_TEXT.warning,
                          )}
                          id={noteId}
                        >
                          <HandPalmIcon
                            aria-hidden
                            className="mt-px size-3.5 shrink-0"
                            weight="duotone"
                          />
                          {note}
                        </span>
                      )}
                    </span>
                    <Switch
                      aria-describedby={note === undefined ? undefined : noteId}
                      aria-labelledby={labelId}
                      checked={isGranted}
                      disabled={isLocked}
                      onCheckedChange={checked => {
                        onValueChange?.(
                          checked
                            ? [...value, id]
                            : value.filter(item => item !== id),
                        );
                      }}
                    />
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
};

export interface AgentPermissionsDecisionProps {
  /** Turns off the allow button, for example when nothing is granted. */
  allowDisabled?: boolean;
  /** Shows progress on the allow button and blocks both. */
  isLoading?: boolean;
  labels: { allow: string; deny: string };
  onAllow: () => void;
  onDeny: () => void;
  /** Replaces the buttons once decided, e.g. "Allowed 2 of 6, for 1 hour". */
  result: React.ReactNode;
  status: "allowed" | "denied" | "pending";
  /** What allowing would grant, e.g. "3 of 6 allowed, for 1 day". */
  summary: React.ReactNode;
}

/**
 * The Allow and Deny row for a `CardFooter`. After the decision it turns into the
 * result and moves focus there, since the pressed button is gone.
 */
export const AgentPermissionsDecision = ({
  allowDisabled,
  isLoading = false,
  labels,
  onAllow,
  onDeny,
  result,
  status,
  summary,
}: AgentPermissionsDecisionProps) => {
  const resultRef = React.useRef<HTMLParagraphElement>(null);
  const shownStatus = React.useRef(status);

  React.useEffect(() => {
    if (shownStatus.current === status) return;
    shownStatus.current = status;
    if (status !== "pending") {
      resultRef.current?.focus({ preventScroll: true });
    }
  }, [status]);

  const ResultIcon = status === "denied" ? ProhibitIcon : CheckIcon;

  return (
    <MotionFeatures>
      <div
        className="-m-1 min-w-0 flex-1"
        data-slot="agent-permissions-decision"
      >
        <AutoHeight>
          <div className="relative p-1">
            <AnimatePresence initial={false} mode="popLayout">
              <m.div
                animate={{
                  opacity: 1,
                  transition: { delay: 0.05, duration: 0.2, ease: ENTER_EASE },
                }}
                exit={{ opacity: 0, transition: { duration: 0.1 } }}
                initial={{ opacity: 0 }}
                key={status}
              >
                {status === "pending" ? (
                  <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-2 pointer-coarse:min-h-11">
                    <span aria-live="polite" className="min-w-0 tabular-nums">
                      {summary}
                    </span>
                    <div className="ms-auto flex flex-wrap items-center justify-end gap-2">
                      <Button
                        disabled={isLoading}
                        onClick={onDeny}
                        size="sm"
                        variant="outline"
                      >
                        <XIcon aria-hidden />
                        {labels.deny}
                      </Button>
                      <Button
                        disabled={allowDisabled}
                        isLoading={isLoading}
                        onClick={onAllow}
                        size="sm"
                      >
                        <CheckIcon aria-hidden />
                        {labels.allow}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p
                    className={cn(
                      "flex min-h-9 items-center gap-2 text-sm font-medium outline-none pointer-coarse:min-h-11",
                      status === "allowed" && FEEDBACK_TONE_TEXT.success,
                    )}
                    ref={resultRef}
                    role="status"
                    tabIndex={-1}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "grid size-6 shrink-0 place-items-center rounded-full",
                        status === "allowed"
                          ? "bg-success-soft"
                          : "bg-foreground/10",
                      )}
                    >
                      <ResultIcon className="size-3.5" />
                    </span>
                    {result}
                  </p>
                )}
              </m.div>
            </AnimatePresence>
          </div>
        </AutoHeight>
      </div>
    </MotionFeatures>
  );
};
