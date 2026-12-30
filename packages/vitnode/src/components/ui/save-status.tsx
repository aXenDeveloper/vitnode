import {
  ArrowClockwiseIcon,
  CloudSlashIcon,
  NotePencilIcon,
  UsersIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import {
  AnimatePresence,
  useIsPresent,
  usePresenceData,
  type Variants,
} from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";
import { RevealPanel } from "@/components/reveal-panel";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

import { Button, buttonVariants } from "./button";
import { FEEDBACK_TONE_TEXT } from "./feedback-tone";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "./popover";
import { Spinner } from "./spinner";

/**
 * Where the work is: `draft` (not saved yet), `saving`, `saved`, `local` (kept
 * on this device only), `failed`, or `conflict` (someone else saved first).
 */
export type SaveState =
  | "conflict"
  | "draft"
  | "failed"
  | "local"
  | "saved"
  | "saving";

/** One line of the “Last saves” list. */
export interface SaveStatusEntry {
  /** A stable key, so a new save opens its row instead of replacing one. */
  id: number | string;
  /** What the save held, such as “Added sunscreen”. */
  label: React.ReactNode;
  /** When it was saved, formatted. */
  time: React.ReactNode;
}

export interface SaveStatusProps<State extends SaveState> {
  /** Extra controls in the details, such as a button that compares versions. */
  children?: React.ReactNode;
  className?: string;
  /** What the current state means. Pressing the status shows it. */
  hint?: string;
  /**
   * The words for every state you use. The widest one sets the width, so the
   * header around the status never shifts. Strings that start with the same
   * words keep them still and swap only the rest.
   */
  labels: Record<State, React.ReactNode>;
  /** Shows a “Try again” button beside a failed save. */
  onRetry?: () => void;
  /** The last saves, newest first. Pressing the status lists up to five. */
  saves?: readonly SaveStatusEntry[];
  state: State;
}

const MAX_SAVES = 5;
const EASE_FLUID = [0.22, 1, 0.36, 1] as const;
const ENTER = { duration: 0.2, ease: EASE_FLUID };
const EXIT = { duration: 0.12, ease: EASE_FLUID };

const FADE: Variants = {
  hidden: { opacity: 0 },
  left: { opacity: 0, transition: { duration: 0.12 } },
  shown: { opacity: 1, transition: { duration: 0.15 } },
};

const WORD: Variants = {
  hidden: { filter: "blur(2px)", opacity: 0, y: 6 },
  left: { filter: "blur(2px)", opacity: 0, transition: EXIT, y: -6 },
  shown: { filter: "blur(0px)", opacity: 1, transition: ENTER, y: 0 },
};

const ICON: Variants = {
  hidden: { filter: "blur(2px)", opacity: 0, scale: 0.5 },
  left: { filter: "blur(2px)", opacity: 0, scale: 0.5, transition: EXIT },
  shown: { filter: "blur(0px)", opacity: 1, scale: 1, transition: ENTER },
};

const RETRY: Variants = {
  hidden: { opacity: 0, x: -6 },
  left: { opacity: 0, transition: EXIT, x: -6 },
  shown: { opacity: 1, transition: ENTER, x: 0 },
};

const DrawnCheck = ({ draw }: { draw: boolean }) => (
  <svg
    aria-hidden
    className="text-success"
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={1.25}
    viewBox="0 0 16 16"
  >
    <circle cx={8} cy={8} fill="currentColor" fillOpacity={0.2} r={6} />
    <m.path
      animate={{ pathLength: 1 }}
      d="m5.5 8.25 1.75 1.75L10.75 6.5"
      initial={draw ? { pathLength: 0 } : false}
      transition={{ delay: 0.06, duration: 0.25, ease: EASE_FLUID }}
    />
  </svg>
);

const StateIcon = ({ draw, state }: { draw: boolean; state: SaveState }) => {
  switch (state) {
    case "conflict":
      return <UsersIcon aria-hidden weight="duotone" />;
    case "draft":
      return (
        <NotePencilIcon aria-hidden className="text-warn" weight="duotone" />
      );
    case "failed":
      return <WarningCircleIcon aria-hidden weight="duotone" />;
    case "local":
      return <CloudSlashIcon aria-hidden weight="duotone" />;
    case "saved":
      return <DrawnCheck draw={draw} />;
    case "saving":
      return <Spinner aria-hidden className="motion-reduce:animate-none" />;
  }
};

const TONES: Partial<Record<SaveState, string>> = {
  conflict: FEEDBACK_TONE_TEXT.warning,
  draft: "text-foreground",
  failed: FEEDBACK_TONE_TEXT.destructive,
};

interface LabelFace {
  id: string;
  label: React.ReactNode;
  tone?: string;
}

/** The words two labels start with, as long as both are the same color. */
const sharedStart = (face: LabelFace, other: LabelFace | null) => {
  if (
    typeof face.label !== "string" ||
    typeof other?.label !== "string" ||
    face.tone !== other.tone
  ) {
    return "";
  }
  const words = face.label.split(/(?<=\s)/u);
  const others = other.label.split(/(?<=\s)/u);
  const end = words.findIndex(
    (word, index) => word.trim() !== others[index]?.trim(),
  );

  return words.slice(0, end === -1 ? undefined : end).join("");
};

const LabelLayer = ({
  face,
  previous,
  variants,
}: {
  face: LabelFace;
  previous: LabelFace | null;
  variants: Variants;
}) => {
  const isPresent = useIsPresent();
  const next = usePresenceData() as LabelFace;
  const start = sharedStart(face, isPresent ? previous : next);

  return (
    <span
      className={cn(
        face.tone,
        !isPresent && "absolute start-0 top-0 w-max whitespace-nowrap",
      )}
    >
      {/* The arriving label shows the shared words, so they never blink. */}
      <span className={isPresent ? undefined : "invisible"}>{start}</span>
      <m.span
        animate="shown"
        className="inline-block whitespace-pre-wrap"
        exit="left"
        initial="hidden"
        variants={variants}
      >
        {typeof face.label === "string"
          ? face.label.slice(start.length)
          : face.label}
      </m.span>
    </span>
  );
};

/** Swaps only the words that differ, so “Saved” stays still in “Saved on this device”. */
const Label = ({
  id,
  label,
  tone,
  variants,
}: LabelFace & { variants: Variants }) => {
  const face: LabelFace = {
    id: typeof label === "string" ? label : id,
    label,
    tone,
  };
  const [shown, setShown] = React.useState<{
    face: LabelFace;
    previous: LabelFace | null;
  }>({ face, previous: null });
  if (shown.face.id !== face.id) setShown({ face, previous: shown.face });

  return (
    <span aria-hidden className="relative min-w-0">
      <AnimatePresence custom={face} initial={false}>
        <LabelLayer
          face={face}
          key={face.id}
          previous={shown.previous}
          variants={variants}
        />
      </AnimatePresence>
    </span>
  );
};

const LastSaves = ({ saves }: { saves: readonly SaveStatusEntry[] }) => {
  const t = useTranslations("core.global.save_status");
  const headingId = React.useId();

  return (
    <div className="flex flex-col gap-1">
      <p className="text-muted-foreground" id={headingId}>
        {t("last_saves")}
      </p>
      <ul aria-labelledby={headingId} className="flex flex-col">
        <AnimatePresence initial={false}>
          {saves.slice(0, MAX_SAVES).map(({ id, label, time }) => (
            <m.li
              animate={{ height: "auto", opacity: 1 }}
              className="overflow-hidden"
              exit={{ height: 0, opacity: 0 }}
              initial={{ height: 0, opacity: 0 }}
              key={id}
              transition={ENTER}
            >
              <span className="flex justify-between gap-4 py-1">
                <span className="min-w-0">{label}</span>
                <span className="text-muted-foreground shrink-0 tabular-nums">
                  {time}
                </span>
              </span>
            </m.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
};

/**
 * The small word beside a title that says where the work is. Keep it mounted
 * and change `state`: the icon and the words that differ swap in place, and
 * the width stays the same. Results are read out once. Saving isn't, so typing
 * stays quiet. With `hint`, `saves` or `children` the word is a button that
 * opens the details.
 *
 * @example
 * <SaveStatus
 *   labels={{ failed: "Not saved", saved: "Saved", saving: "Saving…" }}
 *   onRetry={save}
 *   state={state}
 * />
 */
export function SaveStatus<State extends SaveState>({
  children,
  className,
  hint,
  labels,
  onRetry,
  saves,
  state,
}: SaveStatusProps<State>) {
  const t = useTranslations("core.global.errors");
  const shouldReduceMotion = useReducedMotion();
  const id = React.useId();
  const wordRef = React.useRef<HTMLSpanElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const [result, setResult] = React.useState<null | State>(null);
  if (state !== "saving" && result !== state) setResult(state);

  const states = Object.keys(labels) as State[];
  const variants = shouldReduceMotion ? FADE : WORD;
  const hasSaves = !!saves?.length;
  const hasDetails = !!hint || hasSaves || !!children;

  const face = (
    <>
      <span className="grid size-4 shrink-0 place-items-center *:col-start-1 *:row-start-1 [&_svg]:size-4">
        <AnimatePresence initial={false}>
          <m.span
            animate="shown"
            className={TONES[state]}
            exit="left"
            initial="hidden"
            key={state}
            variants={shouldReduceMotion ? FADE : ICON}
          >
            <StateIcon
              draw={!shouldReduceMotion && result !== null}
              state={state}
            />
          </m.span>
        </AnimatePresence>
      </span>
      <span className="sr-only">{labels[state]}</span>
      <Label
        id={state}
        label={labels[state]}
        tone={TONES[state]}
        variants={variants}
      />
    </>
  );

  return (
    <MotionFeatures>
      <span
        className={cn(
          "text-muted-foreground inline-grid min-w-0 items-start text-sm leading-relaxed wrap-break-word *:col-start-1 *:row-start-1",
          className,
        )}
        data-slot="save-status"
        data-state={state}
      >
        {/* Every label stacked: the widest sets the size. */}
        {states.map(key => (
          <span
            aria-hidden
            className="invisible flex min-h-6 min-w-0 items-center gap-1.5"
            key={key}
          >
            <span className="size-4 shrink-0" />
            <span className="min-w-0">{labels[key]}</span>
          </span>
        ))}

        <span
          className="flex min-h-6 min-w-0 items-center outline-none"
          ref={wordRef}
          tabIndex={-1}
        >
          {hasDetails ? (
            <Popover>
              <PopoverTrigger
                className="focus-visible:outline-ring hover:bg-foreground/5 aria-expanded:bg-foreground/5 ease-fluid relative -mx-1.5 inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-start transition-[background-color] duration-150 focus-visible:outline-2 motion-reduce:transition-none pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2.75"
                ref={triggerRef}
              >
                {face}
              </PopoverTrigger>
              <PopoverContent align="start" className="gap-3" sideOffset={6}>
                <PopoverTitle className="sr-only">{labels[state]}</PopoverTitle>
                <div className="flex flex-col">
                  <RevealPanel
                    className="overflow-clip"
                    id={`${id}-hint`}
                    open={!!hint}
                  >
                    <div
                      className={cn("flex flex-col", hasSaves && "gap-3 pb-3")}
                    >
                      <div className="flex flex-col gap-0.5">
                        <p aria-hidden className="font-medium">
                          {labels[state]}
                        </p>
                        <p className="text-muted-foreground leading-relaxed text-pretty">
                          {hint}
                        </p>
                      </div>
                      {hasSaves ? <div className="bg-border h-px" /> : null}
                    </div>
                  </RevealPanel>
                  {hasSaves ? <LastSaves saves={saves} /> : null}
                </div>
                <RevealPanel
                  className="-mx-1 -my-3 overflow-clip px-1"
                  id={`${id}-extra`}
                  open={!!children}
                >
                  <div className="flex flex-col items-start py-3">
                    {children}
                  </div>
                </RevealPanel>
              </PopoverContent>
            </Popover>
          ) : (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              {face}
            </span>
          )}
        </span>

        {onRetry && "failed" in labels ? (
          // Laid out after the failed label, so it stands still as it leaves.
          <span className="pointer-events-none flex min-w-0 flex-wrap items-center gap-x-1.5">
            <span
              aria-hidden
              className="invisible flex min-h-6 min-w-0 items-center gap-1.5"
            >
              <span className="size-4 shrink-0" />
              <span className="min-w-0">
                {labels.failed as React.ReactNode}
              </span>
            </span>
            <span className="grid shrink-0 *:col-start-1 *:row-start-1">
              <span
                aria-hidden
                className={cn(
                  buttonVariants({ size: "xs", variant: "ghost" }),
                  "invisible",
                )}
              >
                <ArrowClockwiseIcon />
                {t("try_again")}
              </span>
              <AnimatePresence initial={false}>
                {state === "failed" ? (
                  <m.span
                    animate="shown"
                    className="pointer-events-auto"
                    exit="left"
                    initial="hidden"
                    variants={shouldReduceMotion ? FADE : RETRY}
                  >
                    <Button
                      onClick={() => {
                        // The button leaves, so focus stays on the status.
                        (triggerRef.current ?? wordRef.current)?.focus({
                          preventScroll: true,
                        });
                        onRetry();
                      }}
                      size="xs"
                      type="button"
                      variant="ghost"
                    >
                      <ArrowClockwiseIcon aria-hidden />
                      {t("try_again")}
                    </Button>
                  </m.span>
                ) : null}
              </AnimatePresence>
            </span>
          </span>
        ) : null}

        <span className="sr-only" role="status">
          {result === null ? null : labels[result]}
        </span>
      </span>
    </MotionFeatures>
  );
}
