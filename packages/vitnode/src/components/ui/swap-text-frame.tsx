import { cn } from "cn";
import { AnimatePresence, type Transition, type Variants } from "motion/react";
import * as m from "motion/react-m";
import React from "react";

import { MotionFeatures } from "@/components/motion-features";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

// The arriving layer springs in, so a second press mid-swap bends it toward
// the new target instead of restarting. The leaving layer is quicker, but long
// enough to cross the arrival so the swap reads as one movement.
export const SWAP_SPRING: Transition = {
  type: "spring",
  duration: 0.3,
  bounce: 0,
};
export const SWAP_EXIT: Transition = {
  duration: 0.15,
  ease: [0.22, 1, 0.36, 1],
};
export const SWAP_BLUR = "blur(3px)";

const FADE: Transition = { duration: 0.15 };
const INSTANT: Transition = { duration: 0 };

// Reduced motion keeps the crossfade and drops the travel and blur.
export const SWAP_FADE_VARIANTS: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: FADE },
  exit: { opacity: 0, transition: FADE },
};

interface SwapTextFrameProps {
  /** The animated layer, keyed by `value`. Position it over the hidden label. */
  children: React.ReactNode;
  className?: string;
  /** The current label: sizes the frame and is what screen readers get. */
  label: React.ReactNode;
  slot: string;
  value: string;
}

/**
 * The box behind `ActionSwapText` and `TextCascade`: it clips the moving
 * layers, glides its width when `value` changes and exposes only the current
 * label to screen readers.
 */
export function SwapTextFrame({
  children,
  className,
  label,
  slot,
  value,
}: SwapTextFrameProps) {
  const shouldReduceMotion = useReducedMotion();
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

  return (
    <MotionFeatures>
      <m.span
        animate={size ? { width: size.width } : undefined}
        className={cn(
          "relative -my-0.5 inline-block max-w-full py-0.5 whitespace-nowrap",
          className,
        )}
        data-slot={slot}
        initial={false}
        // Clip the rolling layers at the top and bottom, and the leaving label
        // a little past the edge, inside the button's padding, while the width
        // shrinks. The Button itself can't clip: its touch target overflows.
        style={{ clipPath: "inset(0 -0.5rem)" }}
        transition={size?.glide && !shouldReduceMotion ? SWAP_SPRING : INSTANT}
      >
        <span className="sr-only">{label}</span>
        <span
          aria-hidden="true"
          className="invisible inline-block whitespace-pre"
          ref={sizerRef}
        >
          {label}
        </span>
        <AnimatePresence initial={false}>{children}</AnimatePresence>
      </m.span>
    </MotionFeatures>
  );
}
