import { cn } from "cn";
import { AnimatePresence, type Transition, type Variants } from "motion/react";
import * as m from "motion/react-m";
import React from "react";

import { MotionFeatures } from "@/components/motion-features";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { toGraphemes } from "@/lib/graphemes";

import { Button, type ButtonProps } from "./button";
import { textStagger } from "./text-stagger";

/**
 * How the old content leaves and the new content arrives: `blur` scales and
 * blurs in place, `roll` slides up like a counter, `cascade` rolls a text
 * label one letter at a time, `morph` keeps the letters both labels share and
 * glides them into place while only the rest rise in or drop out (icons and
 * non-string labels play `roll`).
 */
type ActionSwapAnimation = "blur" | "cascade" | "morph" | "roll";

// The arriving layer springs in, so a second press mid-swap bends it toward
// the new target instead of restarting. The leaving layer is quicker, but long
// enough to cross the arrival so the swap reads as one morph.
const SPRING: Transition = { type: "spring", duration: 0.3, bounce: 0 };
const EXIT: Transition = { duration: 0.15, ease: [0.22, 1, 0.36, 1] };
const FADE: Transition = { duration: 0.15 };
const INSTANT: Transition = { duration: 0 };
const CASCADE_STAGGER = 0.025;

const BLUR = "blur(2px)";
const ROLL_BLUR = "blur(3px)";

const TEXT_VARIANTS: Record<"blur" | "roll", Variants> = {
  blur: {
    initial: { opacity: 0, scale: 0.9, filter: BLUR },
    animate: { opacity: 1, scale: 1, filter: "blur(0px)", transition: SPRING },
    exit: { opacity: 0, scale: 0.96, filter: BLUR, transition: EXIT },
  },
  roll: {
    initial: { opacity: 0, y: "90%", filter: ROLL_BLUR },
    animate: { opacity: 1, y: "0%", filter: "blur(0px)", transition: SPRING },
    exit: { opacity: 0, y: "-90%", filter: ROLL_BLUR, transition: EXIT },
  },
};

const ICON_VARIANTS: Record<"blur" | "roll", Variants> = {
  blur: {
    initial: { opacity: 0, scale: 0.95, filter: BLUR },
    animate: { opacity: 1, scale: 1, filter: "blur(0px)", transition: SPRING },
    exit: { opacity: 0, scale: 0.97, filter: BLUR, transition: EXIT },
  },
  roll: {
    initial: { opacity: 0, y: 12, filter: ROLL_BLUR },
    animate: { opacity: 1, y: 0, filter: "blur(0px)", transition: SPRING },
    exit: { opacity: 0, y: -12, filter: ROLL_BLUR, transition: EXIT },
  },
};

// Reduced motion keeps the crossfade and drops the travel, scale and blur.
const FADE_VARIANTS: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: FADE },
  exit: { opacity: 0, transition: FADE },
};

const LETTER_VARIANTS: Variants = {
  initial: { opacity: 0, y: "105%", filter: ROLL_BLUR },
  animate: (delay: number) => ({
    opacity: 1,
    y: "0%",
    filter: "blur(0px)",
    transition: { ...SPRING, delay },
  }),
  // Exits stagger at half speed, so the tail of the old label lingers briefly.
  exit: (delay: number) => ({
    opacity: 0,
    y: "-105%",
    filter: ROLL_BLUR,
    transition: { ...EXIT, delay: delay / 2 },
  }),
};

const MORPH_VARIANTS: Variants = {
  initial: { opacity: 0, y: "0.5em", filter: ROLL_BLUR },
  animate: (delay: number) => ({
    opacity: 1,
    y: "0em",
    filter: "blur(0px)",
    transition: { ...SPRING, delay },
  }),
  exit: { opacity: 0, y: "0.5em", filter: ROLL_BLUR, transition: EXIT },
};

// A letter is "the same" in both labels when it is the nth copy of that
// character in each, so "Copy" -> "Copied" keeps C, o and p in place.
const toMorphLetters = (text: string) => {
  const seen = new Map<string, number>();

  return toGraphemes(text).map(letter => {
    const count = seen.get(letter) ?? 0;
    seen.set(letter, count + 1);

    return { key: `${letter}:${count}`, letter };
  });
};

// Only arriving letters stagger, counted from the first new one.
const toMorphDelays = (previous: null | string, text: string) => {
  const previousKeys = new Set(
    toMorphLetters(previous ?? "").map(({ key }) => key),
  );
  const letters = toMorphLetters(text);
  const count = letters.filter(({ key }) => !previousKeys.has(key)).length;
  const step = textStagger(count, CASCADE_STAGGER);
  let arrival = 0;

  return letters.map(letter => {
    if (previousKeys.has(letter.key)) return { ...letter, delay: 0 };
    const delay = arrival * step;
    arrival += 1;

    return { ...letter, delay };
  });
};

/** The letters of `text` with their arrival delays; `null` when it doesn't morph. */
const useMorphLetters = (text: null | string) => {
  const [morph, setMorph] = React.useState({ previous: text, text });
  if (morph.text !== text) {
    setMorph({ previous: morph.text, text });
  }

  return text === null ? null : toMorphDelays(morph.previous, text);
};

interface ActionSwapIconProps {
  /** How the icons swap. `cascade` and `morph` play as `roll`. Defaults to `"blur"`. */
  animation?: ActionSwapAnimation;
  /** The icon for the current `value`. */
  children: React.ReactNode;
  className?: string;
  /** Identifies the current icon. A new value plays the swap. */
  value: string;
}

/**
 * Swaps an icon when `value` changes: the old one leaves while the new one
 * arrives in the same spot, and a change mid-swap redirects instead of
 * restarting. Put it inside a `Button` in place of the bare icon. Decorative:
 * the button's label names the action. Reduced motion crossfades.
 *
 * @example
 * <Button onClick={toggle} variant="outline">
 *   <ActionSwapIcon value={pinned ? "unpin" : "pin"}>
 *     {pinned ? <PushPinSlashIcon /> : <PushPinIcon />}
 *   </ActionSwapIcon>
 *   <ActionSwapText value={pinned ? "unpin" : "pin"}>
 *     {pinned ? t("unpin") : t("pin")}
 *   </ActionSwapText>
 * </Button>
 */
function ActionSwapIcon({
  animation = "blur",
  children,
  className,
  value,
}: ActionSwapIconProps) {
  const shouldReduceMotion = useReducedMotion();
  const variants = shouldReduceMotion
    ? FADE_VARIANTS
    : ICON_VARIANTS[animation === "blur" ? "blur" : "roll"];

  return (
    <MotionFeatures>
      <span
        aria-hidden="true"
        className={cn(
          "inline-grid shrink-0 place-items-center overflow-hidden *:col-start-1 *:row-start-1",
          className,
        )}
        data-slot="action-swap-icon"
      >
        <AnimatePresence initial={false}>
          <m.span
            animate="animate"
            className="inline-flex items-center justify-center"
            exit="exit"
            initial="initial"
            key={value}
            variants={variants}
          >
            {children}
          </m.span>
        </AnimatePresence>
      </span>
    </MotionFeatures>
  );
}

interface ActionSwapTextProps {
  /** How the labels swap. Defaults to `"blur"`. */
  animation?: ActionSwapAnimation;
  /** The label for the current `value`. `cascade` and `morph` need a plain string. */
  children: React.ReactNode;
  className?: string;
  /** Identifies the current label. A new value plays the swap. */
  value: string;
}

/**
 * The label's natural width, measured on the hidden sizer. `glide` says that a
 * new `value` changed it, not a font or a reflow.
 */
const useLabelSize = (value: string) => {
  const sizerRef = React.useRef<HTMLSpanElement>(null);
  const valueRef = React.useRef(value);
  const measuredValueRef = React.useRef(value);
  const [size, setSize] = React.useState<null | {
    glide: boolean;
    width: number;
  }>(null);

  React.useLayoutEffect(() => {
    valueRef.current = value;
  }, [value]);

  React.useEffect(() => {
    const sizer = sizerRef.current;
    // Test DOMs like happy-dom lack ResizeObserver: the width then just
    // follows the label, unanimated.
    if (!sizer || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(([entry]) => {
      // Only a new value glides. Font loading or a parent reflow snaps, so
      // nothing animates that the user didn't just cause.
      const glide = measuredValueRef.current !== valueRef.current;
      measuredValueRef.current = valueRef.current;
      setSize({
        glide,
        width: entry.borderBoxSize[0]?.inlineSize ?? sizer.offsetWidth,
      });
    });
    observer.observe(sizer);

    return () => {
      observer.disconnect();
    };
  }, []);

  return { size, sizerRef };
};

/**
 * Swaps a text label when `value` changes, and glides its width to the new
 * label so the surrounding button resizes smoothly instead of jumping. Screen
 * readers get the current label only, never both during the swap. Reduced
 * motion crossfades and snaps the width.
 */
function ActionSwapText({
  animation = "blur",
  children,
  className,
  value,
}: ActionSwapTextProps) {
  const shouldReduceMotion = useReducedMotion();
  const { size, sizerRef } = useLabelSize(value);

  // Only a plain string splits into letters.
  const text =
    typeof children === "string" && !shouldReduceMotion ? children : null;
  const morphLetters = useMorphLetters(animation === "morph" ? text : null);
  const letters =
    animation === "cascade" && text !== null ? toGraphemes(text) : null;
  const cascadeStep = textStagger(letters?.length ?? 0, CASCADE_STAGGER);
  const variants = shouldReduceMotion
    ? FADE_VARIANTS
    : TEXT_VARIANTS[animation === "blur" ? "blur" : "roll"];

  return (
    <MotionFeatures withLayoutAndDrag={animation === "morph"}>
      <m.span
        animate={size ? { width: size.width } : undefined}
        className={cn(
          "relative -my-0.5 inline-block max-w-full py-0.5 whitespace-nowrap",
          className,
        )}
        data-slot="action-swap-text"
        initial={false}
        // Clip the rolling layers at the top and bottom, and the leaving label
        // a little past the edge, inside the button's padding, while the width
        // shrinks. The Button itself can't clip: its touch target overflows.
        style={{ clipPath: "inset(0 -0.5rem)" }}
        transition={size?.glide && !shouldReduceMotion ? SPRING : INSTANT}
      >
        <span className="sr-only">{children}</span>
        <span
          aria-hidden="true"
          className="invisible inline-block whitespace-pre"
          ref={sizerRef}
        >
          {children}
        </span>
        {morphLetters ? (
          <span
            aria-hidden="true"
            className="absolute start-0 top-0.5 inline-block whitespace-pre"
          >
            {/* The condition picks the `animation` mode, not the label: letters
                leave inside the boundary. */}
            {/* react-doctor-disable-next-line react-doctor/motion-animate-presence-must-outlive-child */}
            <AnimatePresence initial={false} mode="popLayout">
              {morphLetters.map(({ delay, key, letter }) => (
                <m.span
                  animate="animate"
                  className="inline-block whitespace-pre"
                  custom={delay}
                  exit="exit"
                  initial="initial"
                  key={key}
                  layout="position"
                  transition={{ layout: SPRING }}
                  variants={MORPH_VARIANTS}
                >
                  {letter}
                </m.span>
              ))}
            </AnimatePresence>
          </span>
        ) : (
          // The condition picks the `animation` mode, not the label: old labels
          // leave inside the boundary.
          // react-doctor-disable-next-line react-doctor/motion-animate-presence-must-outlive-child
          <AnimatePresence initial={false}>
            {letters ? (
              <m.span
                animate="animate"
                aria-hidden="true"
                className="absolute start-0 top-0.5 inline-block whitespace-pre"
                exit="exit"
                initial="initial"
                key={value}
              >
                {letters.map((letter, index) => (
                  <m.span
                    animate="animate"
                    className="inline-block whitespace-pre"
                    custom={index * cascadeStep}
                    exit="exit"
                    initial="initial"
                    // The position is the slot: the letter at it is what rolls.
                    // oxlint-disable-next-line react/no-array-index-key
                    key={index}
                    variants={LETTER_VARIANTS}
                  >
                    {letter}
                  </m.span>
                ))}
              </m.span>
            ) : (
              <m.span
                animate="animate"
                aria-hidden="true"
                className="absolute start-0 top-0.5 inline-block whitespace-pre"
                exit="exit"
                initial="initial"
                key={value}
                variants={variants}
              >
                {children}
              </m.span>
            )}
          </AnimatePresence>
        )}
      </m.span>
    </MotionFeatures>
  );
}

/** One state of an {@link ActionSwapButton}. */
interface ActionSwapItem {
  /** Accessible name while active. Needed for icon-only sizes. */
  ariaLabel?: string;
  /** Icon shown before the label while active. */
  icon?: React.ReactNode;
  /** Unique key of the state, passed to `onValueChange`. */
  id: string;
  /** Text shown while active. Hidden on icon sizes. */
  label: React.ReactNode;
}

/** Props of {@link ActionSwapButton}: every `Button` prop except `children`. */
type ActionSwapButtonProps = ButtonProps & {
  /** How the label and icon swap. Defaults to `"blur"`. */
  animation?: ActionSwapAnimation;
  children?: never;
  /** Advance to the next item on each press, wrapping at the end. Defaults to `true`. */
  cycle?: boolean;
  /** The first item's id when uncontrolled. Defaults to the first item. */
  defaultValue?: string;
  /** The states the button steps through. */
  items: ActionSwapItem[];
  /** Called with the next item when a press advances the button. */
  onValueChange?: (value: string, item: ActionSwapItem) => void;
  /** The active item's id, for controlled use. */
  value?: string;
};

/**
 * A {@link Button} that steps through `items` on each press, swapping its icon
 * and label with {@link ActionSwapIcon} and {@link ActionSwapText}. Use it for
 * local toggles (play/pause, list/grid). When the state comes from the server,
 * put `ActionSwapIcon`/`ActionSwapText` inside a plain `Button` instead.
 * `event.preventDefault()` in your `onClick` skips the step.
 *
 * @example
 * <ActionSwapButton
 *   items={[
 *     { id: "play", icon: <PlayIcon />, label: t("play") },
 *     { id: "pause", icon: <PauseIcon />, label: t("pause") },
 *   ]}
 *   onValueChange={id => setPlaying(id === "pause")}
 *   variant="outline"
 * />
 */
function ActionSwapButton({
  animation = "blur",
  cycle = true,
  defaultValue,
  items,
  onClick,
  onValueChange,
  value,
  ...props
}: ActionSwapButtonProps) {
  const [uncontrolledValue, setUncontrolledValue] = React.useState(
    defaultValue ?? items[0]?.id,
  );
  const activeIndex = Math.max(
    0,
    items.findIndex(item => item.id === (value ?? uncontrolledValue)),
  );
  const activeItem = items[activeIndex];
  if (!activeItem) return null;

  const iconOnly = props.size?.startsWith("icon");
  const hasIcon = items.some(item => item.icon !== undefined);

  return (
    <Button
      {...props}
      {...(activeItem.ariaLabel ? { "aria-label": activeItem.ariaLabel } : {})}
      onClick={event => {
        onClick?.(event);
        if (event.defaultPrevented || !cycle) return;

        const nextItem = items[(activeIndex + 1) % items.length];
        if (value === undefined) setUncontrolledValue(nextItem.id);
        onValueChange?.(nextItem.id, nextItem);
      }}
    >
      {hasIcon ? (
        <ActionSwapIcon animation={animation} value={activeItem.id}>
          {activeItem.icon}
        </ActionSwapIcon>
      ) : null}
      {iconOnly ? null : (
        <ActionSwapText animation={animation} value={activeItem.id}>
          {activeItem.label}
        </ActionSwapText>
      )}
    </Button>
  );
}

export {
  type ActionSwapAnimation,
  ActionSwapButton,
  type ActionSwapButtonProps,
  ActionSwapIcon,
  type ActionSwapIconProps,
  type ActionSwapItem,
  ActionSwapText,
  type ActionSwapTextProps,
};
