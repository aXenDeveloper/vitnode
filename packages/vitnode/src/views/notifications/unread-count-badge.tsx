import { cn } from "cn";
import { AnimatePresence, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";

import { MotionFeatures } from "@/components/motion-features";
import { SlidingNumber } from "@/components/ui/sliding-number";

const MAX_SHOWN = 99;
const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";
const EASE_IN = [0.4, 0, 1, 1] as const;
const ENTER_TRANSITION = {
  type: "spring",
  duration: 0.4,
  bounce: 0.3,
} as const;
const EXIT = {
  opacity: 0,
  scale: 0,
  transition: { duration: 0.15, ease: EASE_IN },
};
const INSTANT = { duration: 0 };

/**
 * An unread count that pops out of the icon's shoulder when it first becomes
 * non-zero, rolls its digits as it changes, pulses when it grows and shrinks
 * away at zero. Shows `99+` above 99. Static when the user prefers reduced
 * motion.
 */
export const UnreadCountBadge = ({
  className,
  count,
  testId,
}: {
  className?: string;
  count: number;
  testId?: string;
}) => {
  const shouldReduceMotion = useReducedMotion();
  const badge = React.useRef<HTMLSpanElement>(null);
  const previousCount = React.useRef(count);

  React.useEffect(() => {
    const previous = previousCount.current;
    previousCount.current = count;
    // Pulses the committed DOM node when the count grows, from any source.
    // oxlint-disable-next-line react-you-might-not-need-an-effect/no-event-handler
    if (shouldReduceMotion || previous === 0 || count <= previous) return;

    const pulse = badge.current?.animate(
      { easing: EASE_OUT, transform: ["scale(1)", "scale(1.2)", "scale(1)"] },
      350,
    );

    return () => pulse?.cancel();
  }, [count, shouldReduceMotion]);

  return (
    <MotionFeatures>
      <AnimatePresence initial={false}>
        {count > 0 ? (
          <m.span
            animate={{ opacity: 1, scale: 1 }}
            aria-hidden
            className={cn(
              // Grows out of, and shrinks back into, the icon's shoulder.
              "inline-flex origin-bottom-left items-center justify-center rtl:origin-bottom-right",
              className,
            )}
            data-testid={testId}
            exit={
              shouldReduceMotion ? { opacity: 0, transition: INSTANT } : EXIT
            }
            initial={{ opacity: 0, scale: 0 }}
            key="badge"
            ref={badge}
            transition={shouldReduceMotion ? INSTANT : ENTER_TRANSITION}
          >
            <SlidingNumber value={Math.min(count, MAX_SHOWN)} />
            {count > MAX_SHOWN ? "+" : null}
          </m.span>
        ) : null}
      </AnimatePresence>
    </MotionFeatures>
  );
};
