import { cn } from "cn";
import * as m from "motion/react-m";
import React from "react";

import { useReducedMotion } from "@/hooks/use-reduced-motion";
import {
  REVEAL_EXIT_TRANSITION,
  REVEAL_HIDDEN,
  REVEAL_SHOWN,
  REVEAL_TRANSITION,
} from "@/lib/motion";

/**
 * A list row that opens its space when it arrives and closes it when it
 * leaves. Render inside `MotionFeatures` and `AnimatePresence`. Reduced motion
 * only fades.
 */
export const RevealRow = ({
  className,
  layout,
  ...props
}: Omit<React.ComponentProps<typeof m.li>, "animate" | "exit" | "initial">) => {
  const shouldReduceMotion = useReducedMotion();
  const hidden = shouldReduceMotion ? { opacity: 0 } : REVEAL_HIDDEN;

  return (
    <m.li
      animate={shouldReduceMotion ? { opacity: 1 } : REVEAL_SHOWN}
      className={cn("list-none overflow-y-clip", className)}
      exit={{ ...hidden, transition: REVEAL_EXIT_TRANSITION }}
      initial={hidden}
      layout={shouldReduceMotion ? false : layout}
      transition={REVEAL_TRANSITION}
      {...props}
    />
  );
};
