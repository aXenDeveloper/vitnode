import { AnimatePresence, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";

import { MotionFeatures } from "@/components/motion-features";
import {
  REVEAL_EXIT_TRANSITION,
  REVEAL_HIDDEN,
  REVEAL_SHOWN,
  REVEAL_TRANSITION,
  SHAKE_KEYFRAMES,
  SHAKE_TRANSITION,
} from "@/lib/motion";

export interface AlertRevealProps {
  /** The `Alert` to show, or `null` to slide it closed. */
  children: React.ReactNode;
  /**
   * Put the space to the content below here (`pb-4`), not in a `gap` around
   * the component: a gap appears at once and the content jumps.
   */
  className?: string;
  /**
   * Shakes the alert when it appears and every time this changes, e.g. a count
   * of failed attempts. Leave it out for an alert that isn't an error.
   */
  shakeKey?: number | string;
}

const RevealedAlert = ({ children, className, shakeKey }: AlertRevealProps) => {
  const shouldReduceMotion = useReducedMotion();
  // Kept from the first render: only that shake waits for the alert to open.
  // react-doctor-disable-next-line react-doctor/no-derived-useState
  const [firstShakeKey] = React.useState(shakeKey);
  const canShake = shakeKey !== undefined && !shouldReduceMotion;

  return (
    <m.div
      animate={shouldReduceMotion ? { opacity: 1 } : REVEAL_SHOWN}
      className="overflow-y-clip"
      data-slot="alert-reveal"
      exit={{
        ...(shouldReduceMotion ? { opacity: 0 } : REVEAL_HIDDEN),
        transition: REVEAL_EXIT_TRANSITION,
      }}
      initial={shouldReduceMotion ? { opacity: 0 } : REVEAL_HIDDEN}
      transition={REVEAL_TRANSITION}
    >
      {/* A new key remounts the alert, so screen readers read it again too. */}
      <m.div
        animate={canShake ? SHAKE_KEYFRAMES : undefined}
        className={className}
        key={shakeKey}
        transition={{
          ...SHAKE_TRANSITION,
          delay:
            shakeKey === firstShakeKey ? REVEAL_TRANSITION.height.duration : 0,
        }}
      >
        {children}
      </m.div>
    </m.div>
  );
};

/**
 * Fades and slides an {@link Alert} open and closed, moving the content below
 * along, and can shake it when an attempt fails. Keep it mounted and switch
 * its children between the alert and `null`. Reduced motion only fades.
 *
 * @example
 * ```tsx
 * <AlertReveal className="pb-4" shakeKey={attempts}>
 *   {error ? (
 *     <Alert variant="destructive">
 *       <AlertTitle>{error}</AlertTitle>
 *     </Alert>
 *   ) : null}
 * </AlertReveal>
 * ```
 */
export const AlertReveal = ({ children, ...props }: AlertRevealProps) => (
  <MotionFeatures>
    <AnimatePresence initial={false}>
      {children ? (
        <RevealedAlert key="alert" {...props}>
          {children}
        </RevealedAlert>
      ) : null}
    </AnimatePresence>
  </MotionFeatures>
);
