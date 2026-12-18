import {
  AnimatePresence,
  type MotionValue,
  useSpring,
  useTransform,
} from "motion/react";
import * as m from "motion/react-m";
import React from "react";

import { MotionFeatures } from "@/components/motion-features";

import { digitFaceOffset, type formattedPlaces } from "./sliding-number-utils";

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const ROLL_SPRING = { stiffness: 220, damping: 22, mass: 0.4 };
const PLACE_TRANSITION = { type: "spring", duration: 0.35, bounce: 0 } as const;
const DigitFace = ({
  face,
  rolled,
}: {
  face: number;
  rolled: MotionValue<number>;
}) => {
  const y = useTransform(rolled, latest => {
    return `${digitFaceOffset(face, latest) * 100}%`;
  });

  return (
    <m.span
      className="absolute inset-0 flex items-center justify-center"
      style={{ y }}
    >
      {face}
    </m.span>
  );
};

const DigitRoller = ({ target }: { target: number }) => {
  const rolled = useSpring(target, ROLL_SPRING);

  React.useEffect(() => {
    rolled.set(target);
  }, [rolled, target]);

  return (
    <span className="relative inline-block w-[1ch] overflow-y-clip">
      <span className="invisible">0</span>
      {DIGITS.map(face => (
        <DigitFace face={face} key={face} rolled={rolled} />
      ))}
    </span>
  );
};

export const AnimatedDigits = ({
  fractionDigits,
  scaled,
  segments,
}: ReturnType<typeof formattedPlaces>) => (
  <MotionFeatures>
    <AnimatePresence initial={false}>
      {segments.map(segment => {
        if (segment.kind === "text") {
          return <span key={`text:${segment.key}`}>{segment.text}</span>;
        }

        return (
          <m.span
            animate={{ opacity: 1, scaleX: 1 }}
            className="inline-flex overflow-hidden"
            exit={{ opacity: 0, scaleX: 0 }}
            initial={{ opacity: 0, scaleX: 0 }}
            key={`digit:${segment.exponent}`}
            transition={PLACE_TRANSITION}
          >
            <DigitRoller
              target={Math.floor(
                scaled / 10 ** (segment.exponent + fractionDigits),
              )}
            />
          </m.span>
        );
      })}
    </AnimatePresence>
  </MotionFeatures>
);
