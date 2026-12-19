import { BellIcon } from "@phosphor-icons/react/ssr";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";

import { MotionFeatures } from "@/components/motion-features";

const EASE_OUT = [0.22, 1, 0.36, 1] as const;
const SWING = [0, 18, -14, 10, -6, 3, 0];
// The clapper lags the swing and knocks each side of the bell.
const CLAPPER = ["0%", "-10%", "9%", "-6%", "3%", "0%"];
const RING = { duration: 0.8, ease: EASE_OUT };
const WAVE_TIMES = [0, 0.35, 1];
const WAVES = [
  { d: "M3.5 3.5A9 9 0 0 0 1.5 9", x: -1.5 },
  { d: "M20.5 3.5A9 9 0 0 1 22.5 9", x: 1.5 },
];

/** How many times the surrounding {@link RingingIcon} has rung; `0` when still. */
const RingContext = React.createContext(0);

/**
 * Rings the icon like a bell each time `count` grows: it swings from its top
 * edge while two sound waves fade out beside it. Still on the first render
 * and when the user prefers reduced motion. A {@link RingingBellIcon} inside
 * also swings its clapper.
 */
export const RingingIcon = ({
  children,
  count,
}: {
  children: React.ReactNode;
  count: number;
}) => {
  const shouldReduceMotion = useReducedMotion();
  const [previousCount, setPreviousCount] = React.useState(count);
  const [rings, setRings] = React.useState(0);
  if (count !== previousCount) {
    setPreviousCount(count);
    if (count > previousCount) setRings(ring => ring + 1);
  }
  const isRinging = rings > 0 && !shouldReduceMotion;

  return (
    <MotionFeatures>
      <span className="relative inline-flex">
        <m.span
          animate={isRinging ? { rotate: SWING } : undefined}
          className="inline-flex origin-top"
          // Remounting restarts the swing for every new ring.
          key={`bell-${rings}`}
          transition={RING}
        >
          <RingContext value={isRinging ? rings : 0}>{children}</RingContext>
        </m.span>
        {isRinging ? (
          <svg
            aria-hidden
            className="pointer-events-none absolute inset-0 size-full overflow-visible"
            fill="none"
            key={`waves-${rings}`}
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth={2}
            viewBox="0 0 24 24"
          >
            {WAVES.map(wave => (
              <m.path
                animate={{
                  opacity: [0, 0.8, 0],
                  pathLength: 1,
                  x: [0, wave.x, wave.x * 1.6],
                }}
                d={wave.d}
                initial={{ opacity: 0, pathLength: 0 }}
                key={wave.d}
                transition={{
                  duration: 0.6,
                  ease: EASE_OUT,
                  pathLength: { duration: 0.3, ease: EASE_OUT },
                  times: WAVE_TIMES,
                }}
              />
            ))}
          </svg>
        ) : null}
      </span>
    </MotionFeatures>
  );
};

/**
 * A bell icon whose clapper swings when a surrounding {@link RingingIcon}
 * rings. A plain bell anywhere else.
 */
export const RingingBellIcon = ({ className }: { className?: string }) => {
  const rings = React.use(RingContext);
  if (!rings)
    return <BellIcon aria-hidden className={className} weight="duotone" />;

  // The Duotone bell and clapper share a path and meet at y=200.
  return (
    <span className="relative inline-flex">
      <BellIcon
        aria-hidden
        className={className}
        style={{ clipPath: "inset(0 0 21.875% 0)" }}
        weight="duotone"
      />
      <m.span
        animate={{ x: CLAPPER }}
        className="absolute inset-0 inline-flex"
        initial={{ x: "0%" }}
        key={rings}
        transition={RING}
      >
        <BellIcon
          aria-hidden
          className={className}
          style={{ clipPath: "inset(78.125% 0 0)" }}
          weight="duotone"
        />
      </m.span>
    </span>
  );
};
