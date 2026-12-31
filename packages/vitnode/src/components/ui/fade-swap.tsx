import { cn } from "cn";
import { AnimatePresence, useIsPresent } from "motion/react";
import * as m from "motion/react-m";

import { MotionFeatures } from "@/components/motion-features";

const EASE = [0.22, 1, 0.36, 1] as const;
// Waits for the old content to leave, so the two never overlap.
const FADE_IN = { delay: 0.08, duration: 0.2, ease: EASE };
const FADE_OUT = { duration: 0.1, ease: EASE };

const Layer = ({ children }: { children: React.ReactNode }) => {
  const isPresent = useIsPresent();

  return (
    <m.div
      animate={{ opacity: 1 }}
      className="flex min-w-0 items-center gap-2"
      exit={{ opacity: 0, transition: FADE_OUT }}
      inert={!isPresent}
      initial={{ opacity: 0 }}
      transition={FADE_IN}
    >
      {children}
    </m.div>
  );
};

/**
 * Swaps two pieces of content in the same spot when `swapKey` changes. The box
 * fits the larger one until the old one is gone, so nothing is cut off. Add
 * `justify-items-end` for content at the end of a row.
 */
export const FadeSwap = ({
  children,
  className,
  swapKey,
}: {
  children: React.ReactNode;
  className?: string;
  swapKey: string;
}) => (
  <MotionFeatures>
    <div
      className={cn(
        "grid min-w-0 items-center *:col-start-1 *:row-start-1",
        className,
      )}
      data-slot="fade-swap"
    >
      <AnimatePresence initial={false}>
        <Layer key={swapKey}>{children}</Layer>
      </AnimatePresence>
    </div>
  </MotionFeatures>
);
