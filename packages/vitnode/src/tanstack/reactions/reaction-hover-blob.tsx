import { useSpring, useTransform, useVelocity } from "motion/react";
import * as m from "motion/react-m";
import React from "react";

const SPRING_BLOB = { damping: 34, mass: 0.6, stiffness: 520 };

export interface HoverBlobProps {
  active: null | number;
  options: React.RefObject<(HTMLButtonElement | null)[]>;
  reduceMotion: boolean;
}

/**
 * The muted circle behind the hovered option. It glides between options and
 * stretches along the way, faster means wider.
 */
export default function ReactionHoverBlob({
  active,
  options,
  reduceMotion,
}: HoverBlobProps) {
  const x = useSpring(0, SPRING_BLOB);
  const y = useSpring(0, SPRING_BLOB);
  const speed = useVelocity(x);
  const scaleX = useTransform(speed, value =>
    reduceMotion ? 1 : 1 + Math.min(Math.abs(value) / 2200, 0.45),
  );
  const scaleY = useTransform(scaleX, value => 1 - (value - 1) * 0.35);
  const shown = React.useRef(false);

  React.useLayoutEffect(() => {
    const option = active === null ? null : options.current[active];
    if (!option) {
      shown.current = false;

      return;
    }
    // The first hover lands in place; later ones glide from the last option.
    if (shown.current && !reduceMotion) {
      x.set(option.offsetLeft);
      y.set(option.offsetTop);
    } else {
      x.jump(option.offsetLeft);
      y.jump(option.offsetTop);
    }
    shown.current = true;
  }, [active, options, reduceMotion, x, y]);

  return (
    <m.span
      animate={{ opacity: active === null ? 0 : 1 }}
      aria-hidden="true"
      className="bg-muted pointer-events-none absolute top-0 left-0 size-9 rounded-full pointer-coarse:size-11"
      initial={false}
      style={{ scaleX, scaleY, x, y }}
      transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
    />
  );
}
