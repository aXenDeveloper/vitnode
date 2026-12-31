import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";

import { MotionFeatures } from "@/components/motion-features";
import { ENTER_EASE } from "@/lib/motion";

import { AutoHeight } from "./auto-height";

/**
 * A list that crossfades when `swapKey` changes, such as rows grouped another
 * way, while its height glides to the new rows. Changes inside a row leave the
 * list in place. The first render doesn't animate.
 */
export const SwapList = ({
  children,
  className,
  swapKey,
}: {
  /** The `<li>` rows. */
  children: React.ReactNode;
  className?: string;
  /** Names the set of rows shown. */
  swapKey: string;
}) => (
  <MotionFeatures>
    {/* Room for focus rings, which the clipping would cut. */}
    <div className="-m-1">
      <AutoHeight>
        <div className="relative p-1">
          <AnimatePresence initial={false} mode="popLayout">
            <m.ul
              animate={{ opacity: 1 }}
              className={className}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
              initial={{ opacity: 0 }}
              key={swapKey}
              transition={{ delay: 0.05, duration: 0.2, ease: ENTER_EASE }}
            >
              {children}
            </m.ul>
          </AnimatePresence>
        </div>
      </AutoHeight>
    </div>
  </MotionFeatures>
);
