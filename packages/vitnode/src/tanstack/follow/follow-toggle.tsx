import { cn } from "cn";
import {
  AnimatePresence,
  type Transition,
  useReducedMotion,
  type Variants,
} from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";
import { Button } from "@/components/ui/button";
import { toGraphemes } from "@/lib/graphemes";

import type { FollowMessages } from "./query";

const EASE_OUT = [0.16, 1, 0.3, 1] as const;
const SPRING_SWAP: Transition = {
  type: "spring",
  stiffness: 460,
  damping: 30,
  mass: 0.55,
};
const SPRING_LAYOUT: Transition = {
  type: "spring",
  stiffness: 360,
  damping: 32,
  mass: 0.6,
};
const SPRING_LETTER: Transition = {
  type: "spring",
  stiffness: 520,
  damping: 22,
  mass: 0.6,
};
const INSTANT: Transition = { duration: 0 };
const LETTER_STAGGER = 0.035;

/** The spinner shows at least this long, so a fast answer still reads as one beat. */
const LOADING_MS = 600;
/** How long the drawn check holds before the label opens. */
const CONFIRM_MS = 480;

const SWAP_VARIANTS: Variants = {
  initial: { opacity: 0, scale: 0.6, filter: "blur(3px)" },
  animate: {
    opacity: 1,
    scale: 1,
    filter: "blur(0px)",
    transition: SPRING_SWAP,
  },
  exit: {
    opacity: 0,
    scale: 0.6,
    filter: "blur(3px)",
    transition: { duration: 0.12, ease: EASE_OUT },
  },
};

const FADE_VARIANTS: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.15 } },
  exit: { opacity: 0, transition: { duration: 0.15 } },
};

/** Two strokes per shape with matching commands, so `d` morphs between them. */
const STROKES = {
  check: ["M5 12.5L9.5 17", "M9.5 17L19 7"],
  cross: ["M7 7L17 17", "M17 7L7 17"],
  plus: ["M12 5L12 19", "M5 12L19 12"],
} as const;

type FollowShape = keyof typeof STROKES;

/**
 * Where the follow beat is: `loading` collapses the button to a spinner,
 * `confirm` draws a check, `idle` shows the label.
 */
export type FollowBeat = "confirm" | "idle" | "loading";

/**
 * Plays the follow beat around a request: the spinner for as long as it runs
 * (at least {@link LOADING_MS}), then the check, then back to `idle`. A failed
 * request returns to `idle` at once. Reduced motion skips the beat.
 */
export const useFollowBeat = () => {
  const shouldReduceMotion = useReducedMotion();
  const [beat, setBeat] = React.useState<FollowBeat>("idle");
  const run = React.useRef(0);
  const timers = React.useRef<number[]>([]);

  const clear = React.useCallback(() => {
    for (const timer of timers.current) window.clearTimeout(timer);
    timers.current = [];
  }, []);

  React.useEffect(
    () => () => {
      run.current += 1;
      clear();
    },
    [clear],
  );

  const play = (request: Promise<unknown>) => {
    // The mutation's own `onError` reports a failure.
    const settled = request.then(
      () => true,
      () => false,
    );
    if (shouldReduceMotion) return;

    run.current += 1;
    const id = run.current;
    const started = performance.now();
    clear();
    setBeat("loading");

    void settled.then(ok => {
      if (run.current !== id) return;
      if (!ok) {
        setBeat("idle");

        return;
      }

      const wait = Math.max(0, LOADING_MS - (performance.now() - started));
      timers.current.push(
        window.setTimeout(() => {
          setBeat("confirm");
          timers.current.push(
            window.setTimeout(() => {
              setBeat("idle");
            }, CONFIRM_MS),
          );
        }, wait),
      );
    });
  };

  return { beat, play };
};

const SpinnerGlyph = () => (
  <svg
    className="size-4 motion-safe:animate-spin"
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeWidth={2.5}
    viewBox="0 0 24 24"
  >
    <circle cx="12" cy="12" opacity={0.3} r="8" />
    <path d="M12 4a8 8 0 0 1 8 8" />
  </svg>
);

const StrokeGlyph = ({
  draw,
  shape,
}: {
  draw: boolean;
  shape: FollowShape;
}) => {
  const shouldReduceMotion = useReducedMotion();
  const [first, second] = STROKES[shape];
  const stroke = (d: string, delay: number) => (
    <m.path
      animate={{ d, pathLength: 1 }}
      initial={draw && !shouldReduceMotion ? { d, pathLength: 0 } : false}
      transition={
        shouldReduceMotion
          ? INSTANT
          : {
              d: SPRING_SWAP,
              pathLength: { duration: 0.26, ease: EASE_OUT, delay },
            }
      }
    />
  );

  return (
    <svg
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2.5}
      viewBox="0 0 24 24"
    >
      {stroke(first, 0.04)}
      {stroke(second, 0.12)}
    </svg>
  );
};

/** Plus, check or cross morphing stroke by stroke; the spinner swaps in over them. */
const FollowGlyph = ({
  draw,
  state,
}: {
  /** Draw the check in from nothing when it arrives (after the spinner). */
  draw: boolean;
  state: "spinner" | FollowShape;
}) => {
  const shouldReduceMotion = useReducedMotion();
  const layer = state === "spinner" ? "spinner" : "strokes";

  return (
    <span
      aria-hidden="true"
      className="inline-grid size-4 shrink-0 place-items-center *:col-start-1 *:row-start-1"
    >
      <AnimatePresence initial={false}>
        <m.span
          animate="animate"
          className="inline-flex size-4"
          exit="exit"
          initial="initial"
          key={layer}
          variants={shouldReduceMotion ? FADE_VARIANTS : SWAP_VARIANTS}
        >
          {state === "spinner" ? (
            <SpinnerGlyph />
          ) : (
            <StrokeGlyph draw={draw} shape={state} />
          )}
        </m.span>
      </AnimatePresence>
    </span>
  );
};

interface Letter {
  char: string;
  key: number;
}

/**
 * Keys `next` against `previous` by their longest common subsequence: a kept
 * letter keeps its key (and glides), every other letter gets a new one from
 * `firstKey` up (and springs in).
 */
const morphLetters = (
  previous: readonly Letter[],
  next: readonly string[],
  firstKey: number,
): Letter[] => {
  const columns = next.length + 1;
  const table = new Array<number>((previous.length + 1) * columns).fill(0);
  const at = (i: number, j: number) => table[i * columns + j] ?? 0;

  for (let i = previous.length - 1; i >= 0; i--) {
    for (let j = next.length - 1; j >= 0; j--) {
      table[i * columns + j] =
        previous[i]?.char === next[j]
          ? at(i + 1, j + 1) + 1
          : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }

  const letters: Letter[] = [];
  let key = firstKey;
  let i = 0;
  let j = 0;
  while (j < next.length) {
    const char = next[j] ?? "";
    const kept = previous[i];
    if (kept?.char === char) {
      letters.push(kept);
      i++;
      j++;
    } else if (kept && at(i + 1, j) >= at(i, j + 1)) {
      i++;
    } else {
      letters.push({ char, key: key++ });
      j++;
    }
  }

  return letters;
};

/**
 * The label, morphed letter by letter: shared letters glide to their new
 * place, new ones spring up, old ones drop away, and the width springs to fit.
 * An empty label collapses to nothing.
 */
const FollowLabel = ({ text }: { text: string }) => {
  const shouldReduceMotion = useReducedMotion();
  const sizerRef = React.useRef<HTMLSpanElement>(null);
  const textRef = React.useRef(text);
  const measuredTextRef = React.useRef(text);
  const [width, setWidth] = React.useState<null | {
    glide: boolean;
    value: number;
  }>(null);
  const [morph, setMorph] = React.useState(() => {
    const letters = toGraphemes(text).map((char, key) => ({ char, key }));

    return { firstNewKey: letters.length, letters, text };
  });

  // Derived during render, so the letters change in the same commit as the text.
  if (morph.text !== text) {
    const firstNewKey =
      Math.max(-1, ...morph.letters.map(letter => letter.key)) + 1;
    setMorph({
      firstNewKey,
      letters: morphLetters(morph.letters, toGraphemes(text), firstNewKey),
      text,
    });
  }

  React.useLayoutEffect(() => {
    textRef.current = text;
  }, [text]);

  React.useEffect(() => {
    const sizer = sizerRef.current;
    if (!sizer || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      // Only a new label glides; font loading or a reflow snaps.
      const glide = measuredTextRef.current !== textRef.current;
      measuredTextRef.current = textRef.current;
      setWidth({
        glide,
        value: entry.borderBoxSize[0]?.inlineSize ?? sizer.offsetWidth,
      });
    });
    observer.observe(sizer);

    return () => {
      observer.disconnect();
    };
  }, []);

  if (shouldReduceMotion) {
    return (
      <span aria-hidden="true" className="whitespace-pre">
        {text}
      </span>
    );
  }

  return (
    <m.span
      animate={width ? { width: width.value } : undefined}
      aria-hidden="true"
      className="relative -my-0.5 inline-block py-0.5 whitespace-pre"
      initial={false}
      // Clips the letters rising and dropping at the top and bottom, and
      // lets the label run a little into the padding while the width grows.
      style={{ clipPath: "inset(0 -0.5rem)" }}
      transition={width?.glide ? SPRING_SWAP : INSTANT}
    >
      <span
        className="invisible absolute start-0 top-0.5 whitespace-pre"
        ref={sizerRef}
      >
        {text}
      </span>
      <AnimatePresence initial={false} mode="popLayout">
        {morph.letters.map(letter => (
          <m.span
            animate={{ opacity: 1, y: 0 }}
            className="inline-block"
            exit={{
              opacity: 0,
              y: 8,
              transition: { duration: 0.12, ease: EASE_OUT },
            }}
            initial={{ opacity: 0, y: 8 }}
            key={letter.key}
            layout="position"
            layoutDependency={text}
            transition={{
              default: {
                ...SPRING_LETTER,
                delay:
                  Math.max(0, letter.key - morph.firstNewKey) * LETTER_STAGGER,
              },
              layout: SPRING_LAYOUT,
            }}
          >
            {letter.char}
          </m.span>
        ))}
      </AnimatePresence>
    </m.span>
  );
};

// Overrides the outline look while the pointer offers Unfollow.
const UNFOLLOW_CLASS_NAME =
  "border-destructive/40 bg-destructive/5 text-destructive hover:bg-destructive/10 hover:text-destructive dark:border-destructive/40 dark:bg-destructive/10 dark:hover:bg-destructive/15";

type TogglePending = "follow" | "unfollow" | null;

/**
 * Whether a resting mouse turns Following into Unfollow. Off after a follow,
 * until the pointer leaves: the cursor that just followed shouldn't land on
 * Unfollow.
 */
const useUnfollowHover = (beat: FollowBeat) => {
  const [hovered, setHovered] = React.useState(false);
  const [armed, setArmed] = React.useState(true);

  return {
    disarm: () => {
      setArmed(false);
    },
    offersUnfollow: hovered && armed && beat === "idle",
    pointerProps: {
      onPointerEnter: (event: React.PointerEvent) => {
        if (event.pointerType === "mouse") setHovered(true);
      },
      onPointerLeave: () => {
        setHovered(false);
        // The beat shrinks the button out from under a resting pointer; that
        // leave isn't the person moving away.
        if (beat === "idle") setArmed(true);
      },
    },
  };
};

interface ToggleLook {
  beat: FollowBeat;
  following: boolean;
  unfollowing: boolean;
}

const glyphOf = (
  { beat, following, unfollowing }: ToggleLook,
  pending: TogglePending,
): "spinner" | FollowShape => {
  if (beat === "loading" || pending) return "spinner";
  if (beat === "confirm") return "check";
  if (unfollowing) return "cross";

  return following ? "check" : "plus";
};

/** The visible label's message key, or `null` while the beat hides it. */
const labelKeyOf = ({ beat, following, unfollowing }: ToggleLook) => {
  if (beat !== "idle") return null;
  if (unfollowing) return "unfollow";

  return following ? "following" : "follow";
};

/**
 * Follow's main button. Follow shows a plus; a follow collapses it to a
 * spinner, draws a check, then opens it as Following. A mouse resting on
 * Following turns it into a red Unfollow with a cross, but only after the
 * pointer has left once since the follow, so Unfollow never appears under the
 * click that just followed.
 */
export const FollowToggle = ({
  beat,
  className,
  disabled,
  following,
  iconOnly,
  messages = "core.follow",
  onToggle,
  pending,
  size = "sm",
  variant,
}: {
  beat: FollowBeat;
  className?: string;
  /** Another follow action is running. */
  disabled: boolean;
  following: boolean;
  iconOnly?: boolean;
  /** The namespace with `follow`, `following` and `unfollow`. */
  messages?: FollowMessages;
  onToggle: () => void;
  /** The toggle's own request in flight, if any. */
  pending: TogglePending;
  /** Button height: `"sm"` (32px, default) or `"default"` (36px). */
  size?: "default" | "sm";
  variant: "default" | "outline";
}) => {
  const t = useTranslations(messages);
  const { disarm, offersUnfollow, pointerProps } = useUnfollowHover(beat);
  const unfollowing = offersUnfollow && (following || pending === "unfollow");
  const look = { beat, following, unfollowing };
  const labelKey = labelKeyOf(look);
  const label = labelKey ? t(labelKey) : "";
  const busy = beat !== "idle" || pending !== null;

  const props = {
    "aria-pressed": following,
    className: cn(unfollowing && UNFOLLOW_CLASS_NAME, className),
    disabled: disabled && !busy,
    onClick: () => {
      if (busy) return;
      if (!following) disarm();
      onToggle();
    },
    ...pointerProps,
    variant,
  };
  const glyphNode = (
    <FollowGlyph draw={beat === "confirm"} state={glyphOf(look, pending)} />
  );

  if (iconOnly) {
    return (
      <Button
        {...props}
        aria-label={following ? t("following") : t("follow")}
        size="icon"
      >
        <MotionFeatures withLayoutAndDrag>{glyphNode}</MotionFeatures>
      </Button>
    );
  }

  return (
    <Button
      {...props}
      aria-label={following ? t("following") : t("follow")}
      // The label carries its own spacing, so an empty one leaves a square.
      className={cn(
        "gap-0",
        size === "default" ? "px-2.5" : "px-1.75",
        props.className,
      )}
      size={size}
    >
      <MotionFeatures withLayoutAndDrag>
        {glyphNode}
        <FollowLabel text={label ? ` ${label} ` : ""} />
      </MotionFeatures>
    </Button>
  );
};
