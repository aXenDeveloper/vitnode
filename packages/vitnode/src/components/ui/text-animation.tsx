import { cn } from "cn";
import {
  type MotionStyle,
  type TargetAndTransition,
  type Transition,
  useInView,
  type UseInViewOptions,
  type Variants,
} from "motion/react";
import * as m from "motion/react-m";
import React from "react";

import { MotionFeatures } from "@/components/motion-features";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { toGraphemes } from "@/lib/graphemes";

import {
  SWAP_BLUR,
  SWAP_EXIT,
  SWAP_FADE_VARIANTS,
  SWAP_SPRING,
  SwapTextFrame,
} from "./swap-text-frame";
import { textStagger } from "./text-stagger";

const EASE_OUT = [0.22, 1, 0.36, 1] as const;
const EASE_IN_OUT = [0.65, 0, 0.35, 1] as const;

// A word keeps the whitespace after it, so word and letter modes agree on
// where a word ends. Runs of whitespace stay as their own group.
const toWordGroups = (line: string) => line.match(/\S+\s*|\s+/g) ?? [];

// Repeated words and lines need distinct keys that stay stable across renders.
const withKeys = (items: string[]) => {
  const seen = new Map<string, number>();

  return items.map(item => {
    const count = seen.get(item) ?? 0;
    seen.set(item, count + 1);

    return { item, key: `${item}-${count}` };
  });
};

const toRevealGroups = (lines: string[], split: "char" | "word") => {
  let unitCount = 0;
  const groups = withKeys(lines).map(({ item: line, key: lineKey }) => ({
    lineKey,
    words: withKeys(toWordGroups(line)).map(({ item: word, key }) => {
      const letters = split === "char" ? withKeys(toGraphemes(word)) : null;
      unitCount += letters?.length ?? 1;

      return { key, letters, word };
    }),
  }));

  return { groups, unitCount };
};

// Slower and heavier than the UI springs on purpose: a headline drifts in over
// a beat instead of snapping like a control. Still critically damped.
const REVEAL_SPRING = { stiffness: 140, damping: 26, mass: 1.2 };

interface TextRevealProps {
  /** Element rendered as the root. Defaults to `"span"`. */
  as?: React.ElementType;
  /** Starting blur of each word or letter, in pixels. Defaults to `12`. */
  blur?: number;
  className?: string;
  /** Delay before the first word or letter, in seconds. Defaults to `0`. */
  delay?: number;
  /** With `startOnView`, play only the first time the text scrolls in. Defaults to `true`. */
  once?: boolean;
  /** Animate word by word or letter by letter. Defaults to `"word"`. */
  split?: "char" | "word";
  /** Overrides the rise spring. Defaults to `{ stiffness: 140, damping: 26, mass: 1.2 }`. */
  spring?: { damping?: number; mass?: number; stiffness?: number };
  /** Seconds between units, shortened to keep the total stagger within 300ms. Defaults to `0.09`. */
  stagger?: number;
  /** Wait until the text scrolls into view before playing. Defaults to `false`. */
  startOnView?: boolean;
  /** Text to reveal. An array puts each string on its own line. */
  text: string | string[];
  /** How far below each unit starts, as a CSS length or pixels. Defaults to `"40%"`. */
  yOffset?: number | string;
}

/**
 * Reveals text word by word (or letter by letter): each piece rises into place
 * with a spring while its blur clears. Plays on client mount or on scroll
 * with `startOnView`. Server-rendered headlines are visible by default.
 * Change the `key` to replay. Screen readers get the
 * whole text at once. Reduced motion fades the pieces in without travel or blur.
 *
 * Long lines wrap between words, never inside one.
 *
 * @example
 * <TextReveal
 *   as="h2"
 *   className="text-4xl font-semibold"
 *   text={["Build your community", "your way."]}
 * />
 */
function TextReveal({
  as: Comp = "span",
  blur = 12,
  className,
  delay = 0,
  once = true,
  split = "word",
  spring,
  stagger = 0.09,
  startOnView = false,
  text,
  yOffset = "40%",
}: TextRevealProps) {
  const ref = React.useRef<HTMLElement>(null);
  const isInView = useInView(ref, { once, amount: 0.4 });
  const shouldReduceMotion = useReducedMotion(true);
  const shouldPlay = !startOnView || isInView;
  const lines = Array.isArray(text) ? text : [text];
  const riseSpring = { ...REVEAL_SPRING, ...spring };

  const { groups, unitCount } = toRevealGroups(lines, split);
  const step = textStagger(unitCount, stagger);
  let unitIndex = 0;
  const renderUnit = (unit: string, key: string) => {
    const unitDelay = delay + unitIndex * step;
    unitIndex += 1;

    const hidden: TargetAndTransition = shouldReduceMotion
      ? { opacity: 0 }
      : {
          opacity: 0,
          y: yOffset,
          filter: `blur(${blur}px)`,
          willChange: "transform",
        };
    // The layer hint lives only while the unit rises, then frees its memory.
    const shown: TargetAndTransition = shouldReduceMotion
      ? { opacity: 1 }
      : {
          opacity: 1,
          y: 0,
          filter: "blur(0px)",
          transitionEnd: { willChange: "auto" },
        };
    const transition: Transition = shouldReduceMotion
      ? { opacity: { duration: 0.25, ease: EASE_OUT, delay: unitDelay * 0.3 } }
      : {
          y: { type: "spring", ...riseSpring, delay: unitDelay },
          opacity: { duration: 0.7, ease: EASE_OUT, delay: unitDelay },
          filter: { duration: 0.9, ease: EASE_OUT, delay: unitDelay },
        };

    return (
      <m.span
        animate={shouldPlay ? shown : hidden}
        // `whitespace-pre` keeps a unit's trailing space. Inside an
        // inline-block it would otherwise collapse and run the words together.
        className="inline-block whitespace-pre"
        initial={shouldReduceMotion && !startOnView ? false : hidden}
        key={key}
        transition={transition}
      >
        {unit}
      </m.span>
    );
  };

  return (
    <MotionFeatures>
      <Comp
        className={cn("block", className)}
        data-slot="text-reveal"
        ref={ref}
      >
        <span className="sr-only">{lines.join(" ")}</span>
        {groups.map(({ lineKey, words }) => (
          <span aria-hidden="true" className="block" key={lineKey}>
            {words.map(({ word, key, letters }) =>
              letters ? (
                <span className="inline-block whitespace-pre" key={key}>
                  {letters.map(letter => renderUnit(letter.item, letter.key))}
                </span>
              ) : (
                renderUnit(word, key)
              ),
            )}
          </span>
        ))}
      </Comp>
    </MotionFeatures>
  );
}

const SCRAMBLE_GLYPHS = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&@$?/";
const SCRAMBLE_FRAME_MS = 40;

interface TextScrambleProps {
  className?: string;
  /** Longest the scramble runs, in milliseconds. Defaults to 32ms per character, between 420 and 760. */
  duration?: number;
  /** Characters shown while a position is still scrambling. */
  glyphs?: string;
  /** The text to show. A new value scrambles into place. */
  text: string;
}

/**
 * Scrambles into new text when `text` changes: every position cycles through
 * random glyphs and settles left to right. The first render shows the text as
 * is. The box keeps the final text's size, so nothing around it moves while
 * glyphs cycle. Screen readers get the final text only. Reduced motion swaps
 * the text instantly.
 *
 * @example
 * <TextScramble className="font-mono" text={steps[step]} />
 */
function TextScramble({
  className,
  duration,
  glyphs = SCRAMBLE_GLYPHS,
  text,
}: TextScrambleProps) {
  const shouldReduceMotion = useReducedMotion();
  const [display, setDisplay] = React.useState(text);
  const isFirstRunRef = React.useRef(true);

  React.useEffect(() => {
    if (isFirstRunRef.current) {
      isFirstRunRef.current = false;

      return;
    }
    if (shouldReduceMotion || !glyphs) return;

    const characters = toGraphemes(text);
    const glyphList = toGraphemes(glyphs);
    const totalMs =
      duration ?? Math.min(760, Math.max(420, characters.length * 32));
    const startedAt = performance.now();
    let lastFrameAt = 0;
    let frame = 0;

    const tick = (now: number) => {
      const elapsed = now - startedAt;
      if (elapsed >= totalMs) {
        setDisplay(text);

        return;
      }

      if (now - lastFrameAt >= SCRAMBLE_FRAME_MS) {
        lastFrameAt = now;
        const settled = Math.floor((elapsed / totalMs) * characters.length);
        setDisplay(
          characters
            .map((character, index) =>
              index < settled || /\s/.test(character)
                ? character
                : glyphList[Math.floor(Math.random() * glyphList.length)],
            )
            .join(""),
        );
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
    };
  }, [duration, glyphs, shouldReduceMotion, text]);

  return (
    <span
      className={cn(
        "inline-grid whitespace-pre *:col-start-1 *:row-start-1",
        className,
      )}
      data-slot="text-scramble"
    >
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="invisible">
        {text}
      </span>
      <span aria-hidden="true">
        {shouldReduceMotion || !glyphs ? text : display}
      </span>
    </span>
  );
}

const SWEEP_COLORS = ["#60a5fa", "#22d3ee", "#f472b6", "#fb7185", "#fbbf24"];
const TRAIL_HALF_WIDTH = 14;
const SWEEP_START = `-${TRAIL_HALF_WIDTH}%`;
const SWEEP_END = `${100 + TRAIL_HALF_WIDTH}%`;

// Painted text up to the sweep, a band of colors around it, nothing after it.
const toSweepGradient = (colors: string[], textColor: string) => {
  const palette = colors.length > 0 ? colors : SWEEP_COLORS;
  const stops = palette.map((color, index) => {
    const offset =
      palette.length === 1
        ? 0
        : -TRAIL_HALF_WIDTH +
          (index / (palette.length - 1)) * TRAIL_HALF_WIDTH * 2;

    return `${color} calc(var(--text-sweep) ${offset < 0 ? "-" : "+"} ${Math.abs(offset).toFixed(2)}%)`;
  });

  return `linear-gradient(90deg, ${textColor} 0%, ${textColor} calc(var(--text-sweep) - ${TRAIL_HALF_WIDTH}%), ${stops.join(", ")}, transparent calc(var(--text-sweep) + ${TRAIL_HALF_WIDTH}%), transparent 100%)`;
};

interface TextSweepProps {
  className?: string;
  /** Colors of the band that sweeps across each word. */
  colors?: string[];
  /** Delay before the first sweep, in seconds. Defaults to `0`. */
  delay?: number;
  /** One sweep, in seconds. Defaults to `1.2`. */
  duration?: number;
  /** Go back to the first word after the last one. Defaults to `true`. */
  loop?: boolean;
  /** With `startOnView`, start only on the first scroll into view. Defaults to `true`. */
  once?: boolean;
  /** Rest on a revealed word before the next one, in seconds. Defaults to `0.8`. */
  pauseDuration?: number;
  /** The fixed start of the sentence. */
  prefix: string;
  /** Start when the text scrolls into view. Defaults to `true`. */
  startOnView?: boolean;
  /** Color of the text once the band has passed. Defaults to `"var(--foreground)"`. */
  textColor?: string;
  /** IntersectionObserver root margin for `startOnView`. */
  viewMargin?: UseInViewOptions["margin"];
  /** Words that take turns after the prefix. */
  words: string[];
}

/**
 * A fixed sentence whose last word changes: each word is drawn in by a band of
 * colors sweeping from start to end, rests, then the next one takes its place.
 * The word slot is sized to the longest word, so the sentence never shifts.
 * The sentence doesn't wrap. Screen readers get the current word. Reduced
 * motion shows the first word without the sweep.
 *
 * @example
 * <TextSweep
 *   className="text-lg font-semibold sm:text-3xl"
 *   prefix="A home for your"
 *   words={["fans.", "players.", "customers."]}
 * />
 */
function TextSweep({
  className,
  colors = SWEEP_COLORS,
  delay = 0,
  duration = 1.2,
  loop = true,
  once = true,
  pauseDuration = 0.8,
  prefix,
  startOnView = true,
  textColor = "var(--foreground)",
  viewMargin,
  words,
}: TextSweepProps) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const timerRef = React.useRef<null | number>(null);
  const [wordIndex, setWordIndex] = React.useState(0);
  const shouldReduceMotion = useReducedMotion();
  const isInView = useInView(ref, { once, margin: viewMargin, amount: 0.4 });
  const shouldReveal = !startOnView || isInView || shouldReduceMotion;
  const activeIndex = words.length > 0 ? wordIndex % words.length : 0;
  const activeWord = words[activeIndex] ?? "";

  const clearTimer = React.useCallback(() => {
    if (timerRef.current === null) return;
    window.clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  React.useEffect(() => clearTimer, [clearTimer]);

  const scheduleNextWord = () => {
    clearTimer();
    const isLastWord = activeIndex === words.length - 1;
    if (
      shouldReduceMotion ||
      !shouldReveal ||
      words.length < 2 ||
      (isLastWord && !loop)
    ) {
      return;
    }

    timerRef.current = window.setTimeout(() => {
      setWordIndex(index => (index + 1) % words.length);
    }, pauseDuration * 1000);
  };

  const sweep = (transition: Transition): Transition =>
    shouldReduceMotion ? { duration: 0 } : transition;

  return (
    <MotionFeatures>
      <span
        className={cn("inline-flex items-baseline", className)}
        data-slot="text-sweep"
        ref={ref}
      >
        {/* `whitespace-pre` keeps the trailing space, which a flex item trims. */}
        <span className="whitespace-pre">
          {prefix}
          {words.length > 0 ? " " : null}
        </span>
        {words.length > 0 ? (
          <span className="relative inline-grid">
            {[...new Set(words)].map(word => (
              <span
                aria-hidden="true"
                className="invisible col-start-1 row-start-1 whitespace-nowrap"
                key={word}
              >
                {word}
              </span>
            ))}
            <m.span
              animate={{
                "--text-sweep": shouldReveal ? SWEEP_END : SWEEP_START,
                opacity: 1,
                filter: "blur(0px)",
                y: 0,
              }}
              aria-hidden="true"
              // Paint containment keeps the repaint of the moving gradient to
              // the active word.
              className="absolute start-0 top-0 bg-clip-text whitespace-nowrap text-transparent [contain:paint]"
              initial={
                shouldReduceMotion
                  ? false
                  : { opacity: 0.56, filter: "blur(6px)", y: 5 }
              }
              key={`${activeWord}-${activeIndex}`}
              onAnimationComplete={scheduleNextWord}
              style={
                {
                  "--text-sweep": shouldReduceMotion ? SWEEP_END : SWEEP_START,
                  backgroundImage: toSweepGradient(colors, textColor),
                  backgroundRepeat: "no-repeat",
                  backgroundSize: "100% 100%",
                } as MotionStyle
              }
              transition={{
                "--text-sweep": sweep({
                  duration,
                  delay,
                  ease: EASE_IN_OUT,
                }),
                opacity: sweep({ duration: 0.28, ease: EASE_OUT }),
                filter: sweep({ duration: 0.36, ease: EASE_OUT }),
                y: sweep({ duration: 0.36, ease: EASE_OUT }),
              }}
            >
              {activeWord}
            </m.span>
            <span className="sr-only">{activeWord}</span>
          </span>
        ) : null}
      </span>
    </MotionFeatures>
  );
}

const CASCADE_STAGGER = 0.025;

const LETTER_VARIANTS: Variants = {
  initial: { opacity: 0, y: "105%", filter: SWAP_BLUR },
  animate: (delay: number) => ({
    opacity: 1,
    y: "0%",
    filter: "blur(0px)",
    transition: { ...SWAP_SPRING, delay },
  }),
  // Exits stagger at half speed, so the tail of the old label lingers briefly.
  exit: (delay: number) => ({
    opacity: 0,
    y: "-105%",
    filter: SWAP_BLUR,
    transition: { ...SWAP_EXIT, delay: delay / 2 },
  }),
};

interface TextCascadeProps {
  className?: string;
  /** The text to show. A new value rolls in one letter at a time. */
  text: string;
}

/**
 * Rolls new text in one letter at a time when `text` changes: the old letters
 * drop away as the new ones land, start to end, and the width glides to fit.
 * Inside a button use `ActionSwapText`. The first render shows the text as is.
 * Reduced motion crossfades.
 *
 * @example
 * <TextCascade text={t(status)} />
 */
function TextCascade({ className, text }: TextCascadeProps) {
  const shouldReduceMotion = useReducedMotion();
  const letters = shouldReduceMotion ? null : toGraphemes(text);
  const step = textStagger(letters?.length ?? 0, CASCADE_STAGGER);

  return (
    <SwapTextFrame
      className={className}
      label={text}
      slot="text-cascade"
      value={text}
    >
      <m.span
        animate="animate"
        aria-hidden="true"
        className="absolute start-0 top-0.5 inline-block whitespace-pre"
        exit="exit"
        initial="initial"
        key={text}
        variants={letters ? undefined : SWAP_FADE_VARIANTS}
      >
        {letters
          ? letters.map((letter, index) => (
              <m.span
                animate="animate"
                className="inline-block whitespace-pre"
                custom={index * step}
                exit="exit"
                initial="initial"
                // The position is the slot: the letter at it is what rolls.
                // oxlint-disable-next-line react/no-array-index-key
                key={index}
                variants={LETTER_VARIANTS}
              >
                {letter}
              </m.span>
            ))
          : text}
      </m.span>
    </SwapTextFrame>
  );
}

export {
  TextCascade,
  type TextCascadeProps,
  TextReveal,
  type TextRevealProps,
  TextScramble,
  type TextScrambleProps,
  TextSweep,
  type TextSweepProps,
};
