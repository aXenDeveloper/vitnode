import {
  ArrowUUpLeftIcon,
  CheckIcon,
  SparkleIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

import { useReducedMotion } from "@/hooks/use-reduced-motion";

import type {
  EditDecision,
  EditDecisions,
  SuggestedEdit,
  SuggestedEditsContent,
} from "./suggested-edits-utils";

import { Button } from "./button";
import { suggestedEditsText } from "./suggested-edits-utils";
import { ValueSwap } from "./value-swap";

export {
  diffSuggestedEdits,
  type EditDecision,
  type EditDecisions,
  type SuggestedEdit,
  type SuggestedEditsContent,
  suggestedEditsText,
} from "./suggested-edits-utils";

/** Copy for reviewing edits. */
export interface SuggestedEditsLabels {
  accept: string;
  acceptAll: string;
  /** Names one edit for screen readers: `Edit 2 of 4, accepted: replace “a” with “b”`. */
  edit: (
    edit: SuggestedEdit,
    state: { decision?: EditDecision; position: number; total: number },
  ) => string;
  /** Tells screen readers which keys decide an edit. */
  keys: string;
  /** Edits that still wait: `4 edits`. */
  pending: (count: number) => string;
  /** The edit in focus: `Edit 2 of 4`. */
  position: (position: number, total: number) => string;
  reject: string;
  rejectAll: string;
  /** Shown once every edit has a decision. */
  reviewed: string;
  /** What was decided: `3 accepted, 1 rejected`. */
  totals: (accepted: number, rejected: number) => string;
  undo: string;
}

interface Review {
  active: null | string;
  decide: (
    ids: readonly string[],
    decision: EditDecision | undefined,
    focus?: "bar" | "next" | "stay",
  ) => void;
  edits: readonly SuggestedEdit[];
  keysId: string;
  labels: SuggestedEditsLabels;
  setActive: (id: null | string) => void;
  undo: () => void;
}

interface Context {
  content: SuggestedEditsContent;
  decisions: EditDecisions;
  root: React.RefObject<HTMLDivElement | null>;
  /** Missing when the edits are only shown. */
  review?: Review;
}

const SuggestedEditsContext = React.createContext<Context | null>(null);

const useSuggestedEdits = () => {
  const context = React.use(SuggestedEditsContext);
  if (!context) throw new Error("Render this inside <SuggestedEdits>.");

  return context;
};

const NOTHING_DECIDED: EditDecisions = {};

export interface SuggestedEditsProps {
  children: React.ReactNode;
  className?: string;
  /** The passage: strings stay, edits are reviewed. `diffSuggestedEdits` builds it from two versions. */
  content: SuggestedEditsContent;
  /** Controlled decisions. */
  decisions?: EditDecisions;
  defaultDecisions?: EditDecisions;
  /** Copy for the review. Leave it out to show the edits without deciding on them. */
  labels?: SuggestedEditsLabels;
  /** Every decision, with the text it leaves. */
  onDecisionsChange?: (decisions: EditDecisions, text: string) => void;
}

/**
 * Tracked changes inside a passage. Place `SuggestedEditsText` and
 * `SuggestedEditsBar` anywhere inside, such as a card's content and footer.
 * The caller owns applying the text.
 *
 * @example
 * <SuggestedEdits content={content} labels={labels} onDecisionsChange={save}>
 *   <Card variant="secondary">
 *     <CardContent><SuggestedEditsText /></CardContent>
 *     <CardFooter><SuggestedEditsBar summary="Wording only" /></CardFooter>
 *   </Card>
 * </SuggestedEdits>
 */
export function SuggestedEdits({
  children,
  className,
  content,
  decisions: controlled,
  defaultDecisions = NOTHING_DECIDED,
  labels,
  onDecisionsChange,
}: SuggestedEditsProps) {
  const id = React.useId();
  const root = React.useRef<HTMLDivElement>(null);
  const nextFocus = React.useRef<null | string>(null);
  const [uncontrolled, setUncontrolled] = React.useState(defaultDecisions);
  const [history, setHistory] = React.useState<readonly EditDecisions[]>([]);
  const [active, setActive] = React.useState<null | string>(null);
  const decisions = controlled ?? uncontrolled;
  const edits = content.filter(part => typeof part !== "string");

  // Keyboard review moves on: to the next edit, then to the bar.
  React.useLayoutEffect(() => {
    if (!nextFocus.current) return;
    root.current
      ?.querySelector<HTMLElement>(nextFocus.current)
      ?.focus({ preventScroll: true });
    nextFocus.current = null;
  }, [decisions]);

  const change = (next: EditDecisions) => {
    setUncontrolled(next);
    onDecisionsChange?.(next, suggestedEditsText(content, next));
  };

  const review: Review | undefined = labels && {
    active,
    decide: (ids, decision, focus) => {
      const next: Record<string, EditDecision | undefined> = { ...decisions };
      for (const id of ids) next[id] = decision;
      if (!focus) {
        setActive(null);
      } else if (focus !== "stay") {
        const from = edits.findIndex(edit => edit.id === ids[0]);
        const waiting = [...edits.slice(from), ...edits.slice(0, from)].find(
          edit => !next[edit.id],
        );
        nextFocus.current =
          focus === "next" && waiting
            ? `[data-edit="${CSS.escape(waiting.id)}"]`
            : "[data-slot=suggested-edits-bar]";
      }
      setHistory([...history, decisions]);
      change(next);
    },
    edits,
    keysId: `${id}-keys`,
    labels,
    setActive,
    undo: () => {
      setHistory(history.slice(0, -1));
      change(history.at(-1) ?? NOTHING_DECIDED);
      nextFocus.current = "[data-slot=suggested-edits-bar]";
    },
  };

  return (
    <SuggestedEditsContext value={{ content, decisions, review, root }}>
      <div
        className={cn("min-w-0", className)}
        data-slot="suggested-edits"
        ref={root}
      >
        {children}
      </div>
    </SuggestedEditsContext>
  );
}

const LEAVE_MS = 110;
const MOVE = { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };

type Side = "insert" | "remove";
const shows = (decision: EditDecision | undefined, side: Side) =>
  decision === undefined ||
  decision === (side === "insert" ? "accepted" : "rejected");

/** Words as inline spans, so each can slide without changing how the text wraps. */
const Words = ({ id, text }: { id: string; text: string }) => {
  let offset = 0;

  // A word carries its spaces, so a strikethrough fades and moves in one piece.
  return Array.from(text.matchAll(/\S+[^\S\n]*|\s+/gu), ([token]) => {
    const key = `${id}:${offset}`;
    offset += token.length;

    return token.trim() ? (
      <span className="relative" data-word={key} key={key}>
        {token}
      </span>
    ) : (
      token
    );
  });
};

interface Place {
  left: number;
  top: number;
}

const wordPlaces = (box: HTMLElement) => {
  const origin = box.getBoundingClientRect();

  return new Map<string, Place>(
    Array.from(box.querySelectorAll<HTMLElement>("[data-word]"), word => {
      const { left, top } = word.getBoundingClientRect();

      return [
        word.dataset.word ?? "",
        { left: left - origin.left, top: top - origin.top },
      ];
    }),
  );
};

// Farther than this a word would cross text that is still moving.
const SLIDE_PX = 48;

/**
 * Settles words into their new places: a short way along their line, or up and
 * down with it. A word that lands farther away fades in there instead.
 */
const moveWords = (
  box: HTMLElement,
  before: Map<string, Place>,
  height: number,
) => {
  for (const animation of box.getAnimations({ subtree: true })) {
    if (animation.id === "suggested-edit") animation.cancel();
  }
  const options = { ...MOVE, id: "suggested-edit" };
  box.animate(
    [{ height: `${height}px` }, { height: `${box.offsetHeight}px` }],
    options,
  );
  const after = wordPlaces(box);
  // Lines below slide out of the way before more text takes their place.
  const growing = box.scrollHeight > height + 1;
  for (const word of box.querySelectorAll<HTMLElement>("[data-word]")) {
    const from = before.get(word.dataset.word ?? "");
    const to = after.get(word.dataset.word ?? "");
    if (!to) continue;
    const x = from ? from.left - to.left : 0;
    const y = from ? from.top - to.top : 0;
    const sameLine = Math.abs(y) < 1;
    const sameColumn = Math.abs(x) < 0.5;
    if (from && sameLine && sameColumn) continue;
    if (from && (sameLine ? Math.abs(x) < SLIDE_PX : sameColumn)) {
      word.animate(
        [
          { left: `${x}px`, top: `${y}px` },
          { left: "0px", top: "0px" },
        ],
        options,
      );
    } else {
      word.animate([{ opacity: from && !growing ? 0.3 : 0 }, { opacity: 1 }], {
        ...options,
        delay: growing ? 70 : 0,
        fill: "backwards",
      });
    }
  }
};

const EditMark = ({
  decision,
  edit,
  leaving,
  position,
}: {
  decision?: EditDecision;
  edit: SuggestedEdit;
  /** The side that fades before the text closes over it. */
  leaving: (side: Side) => boolean;
  position: number;
}) => {
  const { review } = useSuggestedEdits();
  const side = (name: Side) => {
    const text = edit[name];
    if (!text || !shows(decision, name)) return null;
    const Tag = decision ? "span" : name === "insert" ? "ins" : "del";

    return (
      <Tag
        className={cn(
          "transition-[opacity,color] duration-100 motion-reduce:transition-none",
          leaving(name) && "opacity-0",
          !decision &&
            (name === "insert"
              ? "font-semibold no-underline"
              : "text-muted-foreground decoration-muted-foreground/70 line-through"),
        )}
      >
        {review ? <Words id={`${edit.id}:${name}`} text={text} /> : text}
      </Tag>
    );
  };
  const removed = side("remove");
  const inserted = side("insert");
  const body = (
    <>
      {removed}
      {removed && inserted && !/\s$/u.test(edit.remove ?? "") && " "}
      {inserted}
      {!removed && !inserted && "\u200b"}
    </>
  );
  if (!review) return body;

  const { active, decide, edits, keysId, labels, setActive } = review;
  const state = { decision, position, total: edits.length };

  return (
    <span
      aria-describedby={keysId}
      aria-label={labels.edit(edit, state)}
      className={cn(
        "focus-visible:outline-ring cursor-pointer rounded-sm box-decoration-clone py-0.5 transition-colors duration-150 focus-visible:outline-2 motion-reduce:transition-none",
        active === edit.id && "bg-primary/10 dark:bg-primary/20",
      )}
      data-edit={edit.id}
      onClick={event => {
        // Assistive technology presses without a pointer. A real tap only picks
        // the edit, and the buttons over it decide.
        if (event.detail === 0)
          decide([edit.id], decision ? undefined : "accepted", "next");
      }}
      onFocus={() => setActive(edit.id)}
      onKeyDown={event => {
        const accept = event.key === "Enter" || event.key === " ";
        const reject = event.key === "Backspace" || event.key === "Delete";
        if ((!accept && !reject) || event.repeat) return;
        event.preventDefault();
        decide(
          [edit.id],
          reject ? "rejected" : decision ? undefined : "accepted",
          accept && decision ? "stay" : "next",
        );
      }}
      role="button"
      tabIndex={0}
    >
      {body}
    </span>
  );
};

/** The passage with its edits. Accepting, rejecting and undoing slides the text into place. */
export const SuggestedEditsText = ({ className }: { className?: string }) => {
  const { content, decisions, review } = useSuggestedEdits();
  const shouldReduceMotion = useReducedMotion();
  const box = React.useRef<HTMLDivElement>(null);
  const before = React.useRef<null | {
    height: number;
    places: Map<string, Place>;
  }>(null);
  // The text on screen. It follows a decision once the words that leave have faded.
  const [shown, setShown] = React.useState(decisions);
  const [spot, setSpot] = React.useState<null | (Place & { id: string })>(null);
  const visible = shouldReduceMotion || !review ? decisions : shown;
  const settled = content.every(
    part => typeof part === "string" || visible[part.id] === decisions[part.id],
  );
  const leaves = (edit: SuggestedEdit) => (side: Side) =>
    !!edit[side] &&
    shows(visible[edit.id], side) &&
    !shows(decisions[edit.id], side);
  const anyLeaves = content.some(
    part =>
      typeof part !== "string" &&
      (leaves(part)("insert") || leaves(part)("remove")),
  );

  React.useEffect(() => {
    if (shown === decisions) return;
    const timer = setTimeout(
      () => {
        if (box.current && !shouldReduceMotion) {
          before.current = {
            height: box.current.offsetHeight,
            places: wordPlaces(box.current),
          };
        }
        setShown(decisions);
      },
      anyLeaves && !shouldReduceMotion ? LEAVE_MS : 0,
    );

    return () => clearTimeout(timer);
  }, [anyLeaves, decisions, shouldReduceMotion, shown]);

  const active = review?.edits.find(edit => edit.id === review.active);

  /** Puts the buttons over the line of `element` nearest the pointer. */
  const place = (element: HTMLElement, pointer?: Place) => {
    const origin = box.current?.getBoundingClientRect();
    const rects = Array.from(element.getClientRects());
    const line =
      rects.find(
        rect =>
          pointer && pointer.top >= rect.top && pointer.top <= rect.bottom,
      ) ?? rects[0];
    if (!origin || !line) return;
    setSpot({
      id: element.dataset.edit ?? "",
      left: Math.min(
        Math.max(
          (pointer?.left ?? line.left + line.width / 2) - origin.left,
          48,
        ),
        origin.width - 48,
      ),
      top: line.top - origin.top,
    });
  };
  // Focus moved on while the old text was still showing.
  const placeFocused = React.useEffectEvent(() => {
    const focused = box.current?.querySelector<HTMLElement>(
      "[data-edit]:focus-visible",
    );
    if (focused) place(focused);
  });

  React.useLayoutEffect(() => {
    if (!before.current || !box.current) return;
    moveWords(box.current, before.current.places, before.current.height);
    before.current = null;
    placeFocused();
  }, [shown]);

  const editAt = (target: EventTarget) =>
    target instanceof Element
      ? target.closest<HTMLElement>("[data-edit]")
      : null;

  /** Picks the edit under the pointer or finger. */
  const pick = (event: React.MouseEvent) => {
    const edit = editAt(event.target);
    if (!edit || !review) return;
    const id = edit.dataset.edit ?? null;
    if (id === review.active && id === spot?.id) return;
    place(edit, { left: event.clientX, top: event.clientY });
    review.setActive(id);
  };

  return (
    <div
      className={cn(
        "relative leading-7 wrap-anywhere whitespace-pre-wrap",
        className,
      )}
      data-slot="suggested-edits-text"
      dir="auto"
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          review?.setActive(null);
        }
      }}
      onClick={event => {
        if (event.detail > 0) pick(event);
      }}
      onFocus={event => {
        const edit = editAt(event.target);
        if (edit?.matches(":focus-visible")) place(edit);
      }}
      onPointerLeave={event => {
        if (event.pointerType === "mouse") review?.setActive(null);
      }}
      // Moves only: text sliding under a resting pointer picks nothing.
      onPointerMove={pick}
      ref={box}
    >
      {content.map((part, index) => {
        if (typeof part === "string") {
          const key = `text-${index}`;

          return review ? <Words id={key} key={key} text={part} /> : part;
        }
        return (
          <EditMark
            decision={visible[part.id]}
            edit={part}
            key={part.id}
            leaving={leaves(part)}
            position={
              content
                .slice(0, index + 1)
                .filter(item => typeof item !== "string").length
            }
          />
        );
      })}
      {review && (
        <span className="sr-only" id={review.keysId}>
          {review.labels.keys}
        </span>
      )}
      {review && active && settled && spot?.id === active.id && (
        <div
          className="animate-in fade-in-0 zoom-in-95 bg-popover text-popover-foreground ring-border ease-fluid absolute z-10 flex -translate-x-1/2 -translate-y-[calc(100%-2px)] gap-0.5 rounded-lg p-0.5 leading-none whitespace-nowrap shadow-md ring-1 duration-150 motion-reduce:animate-none"
          data-slot="suggested-edits-actions"
          key={`${spot.id}:${spot.left}:${spot.top}`}
          style={{ left: spot.left, top: spot.top }}
        >
          {decisions[active.id] ? (
            <EditAction
              icon={<ArrowUUpLeftIcon aria-hidden />}
              label={review.labels.undo}
              onPress={() => review.decide([active.id], undefined)}
            />
          ) : (
            <>
              <EditAction
                icon={<CheckIcon aria-hidden className="text-success" />}
                label={review.labels.accept}
                onPress={() => review.decide([active.id], "accepted")}
              />
              <EditAction
                icon={<XIcon aria-hidden className="text-destructive" />}
                label={review.labels.reject}
                onPress={() => review.decide([active.id], "rejected")}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
};

const EditAction = ({
  icon,
  label,
  onPress,
}: {
  icon: React.ReactElement;
  label: string;
  onPress: () => void;
}) => (
  <Button
    aria-label={label}
    className="pointer-coarse:size-11"
    onClick={onPress}
    // Keep focus on the edit. The keyboard decides there with its own keys.
    onMouseDown={event => event.preventDefault()}
    size="icon-xs"
    tabIndex={-1}
    type="button"
    variant="ghost"
  >
    {icon}
  </Button>
);

/** How many edits are left, the edit in focus, and one button for all of them. */
export const SuggestedEditsBar = ({
  className,
  summary,
}: {
  className?: string;
  /** What the edits do as a whole, shown while no edit is in focus. */
  summary?: string;
}) => {
  const { decisions, review } = useSuggestedEdits();
  if (!review) return null;

  const { active, decide, edits, labels, undo } = review;
  const waiting = edits.filter(edit => !decisions[edit.id]);
  const accepted = edits.filter(
    edit => decisions[edit.id] === "accepted",
  ).length;
  const done = waiting.length === 0;
  const index = edits.findIndex(edit => edit.id === active);
  const count = done ? labels.reviewed : labels.pending(waiting.length);
  const totals = labels.totals(accepted, edits.length - accepted);
  const title = index < 0 ? count : labels.position(index + 1, edits.length);
  const detail =
    (index < 0 ? undefined : edits[index].reason) ?? (done ? totals : summary);
  const decideAll = (decision: EditDecision) =>
    decide(
      waiting.map(edit => edit.id),
      decision,
      "bar",
    );

  return (
    <div className={cn("@container w-full", className)}>
      <div
        aria-label={count}
        className="flex flex-col gap-2 outline-none @sm:flex-row @sm:items-center"
        data-slot="suggested-edits-bar"
        role="group"
        tabIndex={-1}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <SparkleIcon
            aria-hidden
            className="text-primary size-4.5 shrink-0"
            weight="duotone"
          />
          <div className="flex min-w-0 flex-1 flex-col">
            <ValueSwap
              className="text-foreground w-full text-sm leading-5 font-medium tabular-nums"
              swapKey={title}
            >
              {title}
            </ValueSwap>
            <ValueSwap
              className="text-muted-foreground min-h-4 w-full text-xs leading-4"
              swapKey={detail ?? ""}
            >
              {detail ?? ""}
            </ValueSwap>
          </div>
        </div>
        <div className="grid shrink-0 *:col-start-1 *:row-start-1 *:transition-[opacity,visibility] *:duration-150 *:motion-reduce:transition-none">
          <div
            className={cn(
              "grid grid-cols-2 gap-2 @sm:flex",
              done ? "invisible opacity-0 duration-75!" : "delay-75",
            )}
            inert={done}
          >
            <Button
              onClick={() => decideAll("rejected")}
              size="sm"
              type="button"
              variant="outline"
            >
              <XIcon aria-hidden />
              {labels.rejectAll}
            </Button>
            <Button
              onClick={() => decideAll("accepted")}
              size="sm"
              type="button"
            >
              <CheckIcon aria-hidden />
              {labels.acceptAll}
            </Button>
          </div>
          <Button
            className={cn(
              "@sm:justify-self-end",
              done ? "delay-75" : "invisible opacity-0 duration-75!",
            )}
            inert={!done}
            onClick={undo}
            size="sm"
            type="button"
            variant="outline"
          >
            <ArrowUUpLeftIcon aria-hidden />
            {labels.undo}
          </Button>
        </div>
      </div>
      <span className="sr-only" role="status">
        {done ? `${count}. ${totals}` : count}
      </span>
    </div>
  );
};
