import { AnimatePresence, useIsPresent, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";

import { ConfirmationFrame } from "@/components/confirmation-frame";
import { MotionFeatures } from "@/components/motion-features";
import { ENTER_EASE } from "@/lib/motion";

/** `back` plays the slide the other way, for returning to an earlier step. */
export type StepDirection = "back" | "forward";

const STEP_OFFSET_PX = 16;
const RESIZE_MS = 300;

// The short delay lets the old step fade first, so the two never read as
// overlapping text. Both end together with the resize.
const ENTER_TRANSITION = { delay: 0.05, duration: 0.25, ease: ENTER_EASE };
const EXIT_TRANSITION = { duration: 0.15, ease: ENTER_EASE };

const STEP_VARIANTS = {
  center: { opacity: 1, transition: ENTER_TRANSITION, x: 0 },
  enter: (offset: number) => ({ opacity: 0, x: offset }),
  exit: (offset: number) => ({
    opacity: 0,
    transition: EXIT_TRANSITION,
    x: -offset,
  }),
};

/**
 * Glides the element the returned ref is on to its new size when `step`
 * changes. Other changes resize it at once. When one component glides both,
 * call it for `height` first: an animated width would wrap the content the
 * height is measured from.
 */
export const useStepResize = <T extends HTMLElement = HTMLDivElement>(
  step: string | undefined,
  property: "height" | "maxWidth",
) => {
  const shouldReduceMotion = useReducedMotion();
  const ref = React.useRef<T>(null);
  const sizeRef = React.useRef(0);
  const shownStepRef = React.useRef(step);

  React.useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      sizeRef.current =
        property === "height" ? element.offsetHeight : element.offsetWidth;
    });
    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [property]);

  React.useLayoutEffect(() => {
    const element = ref.current;
    if (!element || shownStepRef.current === step) return;
    shownStepRef.current = step;

    const from = sizeRef.current;
    const to =
      property === "height" ? element.offsetHeight : element.offsetWidth;
    if (shouldReduceMotion || !from || from === to) return;

    const animation = element.animate(
      [{ [property]: `${from}px` }, { [property]: `${to}px` }],
      {
        duration: RESIZE_MS,
        easing: `cubic-bezier(${ENTER_EASE.join(",")})`,
      },
    );

    return () => {
      animation.cancel();
    };
  }, [property, shouldReduceMotion, step]);

  return ref;
};

/**
 * One step. While the container glides to another width, both steps keep their
 * own and stay centered in it, so neither wraps or drifts. The leaving step
 * can't be used, and focus moves into the arriving one, unless a field in it
 * already took it with `autoFocus`.
 */
const StepPanel = ({
  children,
  isFirst,
  offset,
}: {
  children: React.ReactNode;
  isFirst: boolean;
  offset: number;
}) => {
  const isPresent = useIsPresent();
  const ref = React.useRef<HTMLDivElement>(null);
  const widthRef = React.useRef(0);
  const isArriving = React.useRef(!isFirst);

  React.useEffect(() => {
    const panel = ref.current;
    if (!panel || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      widthRef.current = panel.offsetWidth;
    });
    observer.observe(panel);

    return () => {
      observer.disconnect();
    };
  }, []);

  React.useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel || (isPresent && !isArriving.current)) return;

    // Arriving, the layout is already final here: the glide starts after.
    const width = isPresent ? panel.offsetWidth : widthRef.current;
    if (width) panel.style.width = `${width}px`;
  }, [isPresent]);

  React.useEffect(() => {
    const panel = ref.current;
    if (!isArriving.current || !panel) return;
    isArriving.current = false;

    if (!panel.contains(document.activeElement)) {
      panel.focus({ preventScroll: true });
    }
  }, []);

  return (
    <m.div
      animate="center"
      className={
        isPresent
          ? "flex justify-center"
          : "absolute inset-x-0 top-0 flex justify-center"
      }
      custom={offset}
      exit="exit"
      inert={!isPresent}
      initial="enter"
      onAnimationComplete={() => {
        if (isPresent) ref.current?.style.removeProperty("width");
      }}
      variants={STEP_VARIANTS}
    >
      <div className="w-full shrink-0 outline-none" ref={ref} tabIndex={-1}>
        {children}
      </div>
    </m.div>
  );
};

/**
 * Steps that replace each other in place: the next one slides in while the
 * last one leaves. Put `useStepResize` on the surrounding box, with
 * `overflow-clip`, so it glides along. Reduced motion only crossfades.
 */
export const StepPanels = ({
  children,
  direction = "forward",
  step,
}: {
  children: React.ReactNode;
  direction?: StepDirection;
  /** Names the current step; a new value plays the transition. */
  step: string;
}) => {
  const shouldReduceMotion = useReducedMotion();
  const [firstStep, setFirstStep] = React.useState<null | string>(step);
  // Only the very first render arrives without motion or a focus move.
  if (firstStep !== null && firstStep !== step) setFirstStep(null);

  const offset = shouldReduceMotion
    ? 0
    : direction === "back"
      ? -STEP_OFFSET_PX
      : STEP_OFFSET_PX;

  return (
    <MotionFeatures>
      <div className="relative">
        <AnimatePresence custom={offset} initial={false}>
          <StepPanel isFirst={step === firstStep} key={step} offset={offset}>
            {children}
          </StepPanel>
        </AnimatePresence>
      </div>
    </MotionFeatures>
  );
};

/**
 * {@link StepPanels} with their own gliding box, for swapping one part of a
 * form or card, such as a field, while the rest stays still.
 */
export const StepSwap = (props: React.ComponentProps<typeof StepPanels>) => {
  const boxRef = useStepResize(props.step, "height");

  return (
    <div>
      {/* Room for focus rings, which the clipping would cut. */}
      <div className="-m-1 overflow-clip p-1" ref={boxRef}>
        <StepPanels {...props} />
      </div>
    </div>
  );
};

const FadingText = (props: React.ComponentProps<typeof m.span>) => {
  const isPresent = useIsPresent();

  return <m.span aria-hidden={!isPresent || undefined} {...props} />;
};

const StepTextBody = ({ children }: { children: string }) => (
  <MotionFeatures>
    <AnimatePresence initial={false} mode="popLayout">
      <FadingText
        animate={{ opacity: 1 }}
        className="block"
        exit={{ opacity: 0, transition: EXIT_TRANSITION }}
        initial={{ opacity: 0 }}
        key={children}
        transition={ENTER_TRANSITION}
      >
        {children}
      </FadingText>
    </AnimatePresence>
  </MotionFeatures>
);

/**
 * Crossfades a title or description when its text changes. For the header of
 * {@link DialogSteps}, which glides the height itself.
 */
export const StepText = ({ children }: { children: string }) => (
  <span className="relative block">
    <StepTextBody>{children}</StepTextBody>
  </span>
);

/** {@link StepText} that also glides to the new text's height. */
export const GlidingStepText = ({ children }: { children: string }) => {
  const boxRef = useStepResize<HTMLSpanElement>(children, "height");

  return (
    <span className="relative block overflow-clip" ref={boxRef}>
      <StepTextBody>{children}</StepTextBody>
    </span>
  );
};

/**
 * The inside of a `DialogContent` whose steps replace each other: see
 * {@link StepPanels}. The dialog glides to each step's height.
 */
export const DialogSteps = ({
  children,
  footer,
  header,
  step,
}: {
  children: React.ReactNode;
  /** In a framed DialogContent, the secondary actions below the panel. */
  footer?: React.ReactNode;
  /** Stays in place between steps; put changing text in {@link StepText}. */
  header: React.ReactNode;
  /** Names the current step; a new value plays the transition. */
  step: string;
}) => {
  const frameRef = useStepResize(step, "height");

  if (footer !== undefined) {
    return (
      <ConfirmationFrame footer={footer} ref={frameRef}>
        {header}
        <StepPanels step={step}>{children}</StepPanels>
      </ConfirmationFrame>
    );
  }

  return (
    // Reaches the dialog's edges so a footer's full-width band isn't cut.
    <div
      className="relative -m-6 flex flex-col gap-4 overflow-clip p-6"
      ref={frameRef}
    >
      {header}
      <StepPanels step={step}>{children}</StepPanels>
    </div>
  );
};
