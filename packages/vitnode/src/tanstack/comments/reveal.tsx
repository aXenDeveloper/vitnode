import { cn } from "cn";
import {
  AnimatePresence,
  PresenceContext,
  useReducedMotion,
} from "motion/react";
import * as m from "motion/react-m";
import React from "react";

import { MotionFeatures } from "@/components/motion-features";

const HIDDEN = { height: 0, opacity: 0 } as const;

const ENTER_TRANSITION = {
  default: { bounce: 0, duration: 0.3, type: "spring" },
  opacity: { duration: 0.16, ease: "easeOut" },
} as const;

const EXIT_TRANSITION = {
  default: { bounce: 0, duration: 0.22, type: "spring" },
  opacity: { duration: 0.12, ease: "easeOut" },
} as const;

const REDUCED_TRANSITION = {
  default: { duration: 0 },
  opacity: { duration: 0.12, ease: "easeOut" },
} as const;

interface CommentRevealValue {
  /** Runs `run` once the panel has stopped moving, or now if it has. */
  whenSettled: (run: () => void) => void;
}

const CommentRevealContext = React.createContext<CommentRevealValue | null>(
  null,
);

/** The `CommentRevealPanel` around this component, if any. */
export const useCommentReveal = () => React.use(CommentRevealContext);

/**
 * Opens and closes comment forms in place like an accordion. Give each
 * conditional child a `key` and wrap it in `CommentRevealPanel`; swapping two
 * panels collapses one while the other grows. Panels present on first render
 * do not animate.
 *
 * The panels share one box, hidden while empty, so a parent's `gap` never
 * opens between them. Inside a `gap` parent, cancel the gap with a negative
 * top margin in `className` and put the space in the panel's padding, so it
 * grows with the panel instead of appearing at once.
 */
export const CommentReveal = ({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) => (
  <MotionFeatures>
    <div className={cn("empty:hidden", className)}>
      <AnimatePresence initial={false}>{children}</AnimatePresence>
    </div>
  </MotionFeatures>
);

/**
 * One panel of `CommentReveal`: grows from zero height and fades in, and
 * follows its content's height while open - a form replacing its loading
 * skeleton glides instead of jumping. It clips only while its height moves,
 * so focus rings show once it settles; a form inside focuses itself only
 * then (`useCommentReveal`). Put padding in `className`, which
 * styles an inner box, never on the panel itself.
 */
export const CommentRevealPanel = ({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) => {
  const shouldReduceMotion = useReducedMotion();
  const presence = React.use(PresenceContext);
  const innerRef = React.useRef<HTMLDivElement>(null);
  const [height, setHeight] = React.useState<"auto" | number>("auto");
  const [isClipped, setIsClipped] = React.useState(presence?.initial !== false);
  // Mounting a form (an editor) is heavy, and a spring started in that commit
  // spends its first frames while it runs, so the panel jumps open. The panel
  // stays closed through that commit and starts growing on a fresh frame.
  const [isStarted, setIsStarted] = React.useState(presence?.initial === false);
  const isSettledRef = React.useRef(presence?.initial === false);
  const pendingRef = React.useRef<(() => void)[]>([]);
  const reveal = React.useMemo<CommentRevealValue>(
    () => ({
      whenSettled: run => {
        if (isSettledRef.current) run();
        else pendingRef.current.push(run);
      },
    }),
    [],
  );

  React.useEffect(() => {
    if (isStarted) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        setIsStarted(true);
      });
    });

    return () => {
      cancelAnimationFrame(frame);
    };
  }, [isStarted]);

  React.useEffect(() => {
    const inner = innerRef.current;
    if (!inner) return;
    let isFirstReport = true;
    const observer = new ResizeObserver(([entry]) => {
      // The first report is the size `auto` already opens to; following it
      // would restart the opening spring a frame in.
      if (isFirstReport) {
        isFirstReport = false;
        return;
      }
      if (entry) setHeight(entry.target.getBoundingClientRect().height);
    });
    observer.observe(inner);

    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <m.div
      animate={
        isStarted
          ? {
              // Pushes the comments below down as it grows; a transform would overlap
              // them and squash the form. One small panel at a time, so the layout is cheap.
              // react-doctor-disable-next-line react-doctor/no-layout-property-animation
              height,
              opacity: 1,
              transition: shouldReduceMotion
                ? REDUCED_TRANSITION
                : ENTER_TRANSITION,
            }
          : HIDDEN
      }
      className={isClipped ? "overflow-hidden" : undefined}
      exit={{
        ...HIDDEN,
        transition: shouldReduceMotion ? REDUCED_TRANSITION : EXIT_TRANSITION,
      }}
      initial={HIDDEN}
      onAnimationComplete={() => {
        if (!isStarted) return;
        isSettledRef.current = true;
        setIsClipped(false);
        const pending = pendingRef.current;
        pendingRef.current = [];
        for (const run of pending) run();
      }}
      onAnimationStart={() => {
        isSettledRef.current = false;
        setIsClipped(true);
      }}
    >
      <div className={className} ref={innerRef}>
        <CommentRevealContext value={reveal}>{children}</CommentRevealContext>
      </div>
    </m.div>
  );
};
