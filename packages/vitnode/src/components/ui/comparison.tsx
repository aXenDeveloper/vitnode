import { cn } from "cn";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import {
  animate,
  type AnimationPlaybackControls,
  type MotionValue,
  useInView,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  useVelocity,
} from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";

import {
  bendFromVelocity,
  clampPosition,
  cutPolygon,
  dividerPath,
  positionFromKey,
  positionFromPointer,
} from "./comparison-utils";

const GLIDE_TRANSITION = {
  type: "spring",
  visualDuration: 0.3,
  bounce: 0,
} as const;
// A short spring while dragging: the divider trails the pointer just enough
// for the line to bend with the speed.
const FOLLOW_TRANSITION = {
  type: "spring",
  visualDuration: 0.08,
  bounce: 0,
} as const;
const BEND_SPRING = { stiffness: 320, damping: 18 };
// A press this close to the divider grabs it where it is, without a jump.
const GRAB_RADIUS = 20;
// Touch waits for this much movement: sideways drags, vertical scrolls.
const TOUCH_SLOP = 6;

const ComparisonContext = React.createContext<null | {
  bend: MotionValue<number>;
  mode: "drag" | "hover";
  position: MotionValue<number>;
}>(null);

const useComparison = () => {
  const context = React.use(ComparisonContext);

  if (!context) {
    throw new Error("Comparison parts must be used inside <Comparison>");
  }

  return context;
};

interface Gesture {
  offset: number;
  pending: boolean;
  pointerId: number;
  startX: number;
  startY: number;
}

/**
 * A before/after slider over two overlaid {@link ComparisonItem}s, with an
 * optional {@link ComparisonHandle} and {@link ComparisonLabel}s.
 *
 * In `"drag"` mode (default) a press glides the divider to the pointer, and a
 * press on the divider grabs it in place. Touch drags start only when the
 * finger moves sideways, so vertical page scrolling still works. In `"hover"`
 * mode the divider follows the pointer.
 *
 * The divider bends with its speed, and in drag mode it sweeps once when the
 * slider first scrolls into view (`hint`), without changing the position.
 * Reduced motion turns off the glide, bend and hint.
 *
 * It is a keyboard slider: arrow keys move 1% (10% with Shift), Page Up/Down
 * 10%, Home/End to the ends. The label defaults to the translated "Comparison
 * slider". Positions are percentages from 0 (all right item) to 100 (all left
 * item); use `position` + `onPositionChange` to control it.
 *
 * @example
 * <Comparison aria-label="Photo, before and after editing" className="aspect-video">
 *   <ComparisonItem position="left"><img alt="" draggable={false} src={before} /></ComparisonItem>
 *   <ComparisonItem position="right"><img alt="" draggable={false} src={after} /></ComparisonItem>
 *   <ComparisonLabel position="left">Before</ComparisonLabel>
 *   <ComparisonLabel position="right">After</ComparisonLabel>
 *   <ComparisonHandle />
 * </Comparison>
 */
function Comparison({
  "aria-label": ariaLabel,
  className,
  defaultPosition = 50,
  disabled = false,
  hint = true,
  mode = "drag",
  onPositionChange,
  position: controlledPosition,
  ref,
  ...props
}: Omit<React.ComponentProps<"div">, "defaultValue"> & {
  /** Where the divider starts when uncontrolled, from 0 to 100. */
  defaultPosition?: number;
  /** Locks the divider, removes it from the tab order and skips the hint. */
  disabled?: boolean;
  /** Sweep the divider once when the slider first scrolls into view (drag mode only). */
  hint?: boolean;
  /** `"drag"` to press and drag, `"hover"` to follow the pointer. */
  mode?: "drag" | "hover";
  /** Called with the new position as the user moves the divider. */
  onPositionChange?: (position: number) => void;
  /** Controlled position, from 0 to 100. */
  position?: number;
}) {
  const t = useTranslations("core.global");
  const initial = clampPosition(controlledPosition ?? defaultPosition);
  const position = useMotionValue(initial);
  const hintOffset = useMotionValue(0);
  const display = useTransform<number, number>(
    [position, hintOffset],
    ([value, offset]) => clampPosition(value + offset),
  );
  const shouldReduceMotion = useReducedMotion() ?? false;
  const reduceMotionRef = React.useRef(shouldReduceMotion);
  React.useEffect(() => {
    reduceMotionRef.current = shouldReduceMotion;
  }, [shouldReduceMotion]);
  const velocity = useVelocity(display);
  const bend = useSpring(
    useTransform(velocity, value =>
      reduceMotionRef.current ? 0 : bendFromVelocity(value),
    ),
    BEND_SPRING,
  );

  // The value last set by the user or the `position` prop. Moves animate
  // towards it, so repeated key presses add up even mid-glide.
  const targetRef = React.useRef(initial);
  // Only the rounded value reaches the DOM (aria-valuenow), so a drag
  // re-renders once per whole percent instead of on every pointer move.
  const [rounded, setRounded] = React.useState(() => Math.round(initial));
  const [isDragging, setIsDragging] = React.useState(false);
  const gestureRef = React.useRef<Gesture | null>(null);

  const frameRef = React.useRef<HTMLDivElement>(null);
  const isInView = useInView(frameRef, { once: true, amount: 0.6 });
  const hintControlsRef = React.useRef<AnimationPlaybackControls | null>(null);
  const hintDoneRef = React.useRef(false);

  const stopHint = () => {
    hintDoneRef.current = true;
    if (!hintControlsRef.current) return;

    hintControlsRef.current.stop();
    hintControlsRef.current = null;
    animate(hintOffset, 0, GLIDE_TRANSITION);
  };

  React.useEffect(() => {
    if (
      !isInView ||
      !hint ||
      mode !== "drag" ||
      disabled ||
      shouldReduceMotion ||
      hintDoneRef.current
    ) {
      return;
    }

    const controls = animate(hintOffset, [0, 10, -10, 0], {
      delay: 0.25,
      duration: 1.6,
      ease: "easeInOut",
      times: [0, 0.3, 0.7, 1],
      onComplete: () => {
        hintDoneRef.current = true;
      },
    });
    hintControlsRef.current = controls;

    return () => {
      controls.stop();
      hintOffset.set(0);
    };
  }, [disabled, hint, hintOffset, isInView, mode, shouldReduceMotion]);

  const moveTo = (
    next: number,
    transition: typeof FOLLOW_TRANSITION | typeof GLIDE_TRANSITION,
  ) => {
    if (reduceMotionRef.current) {
      position.stop();
      position.set(next);

      return;
    }

    animate(position, next, transition);
  };

  const commit = (
    next: number,
    transition: typeof FOLLOW_TRANSITION | typeof GLIDE_TRANSITION,
  ) => {
    const clamped = clampPosition(next);
    if (clamped === targetRef.current) return;

    targetRef.current = clamped;
    setRounded(Math.round(clamped));
    moveTo(clamped, transition);
    onPositionChange?.(clamped);
  };

  // Syncs the motion value with a controlled `position`. The user's own moves
  // already set targetRef, so their echo through the prop is a no-op.
  React.useEffect(() => {
    const next = clampPosition(controlledPosition ?? targetRef.current);
    // oxlint-disable-next-line react-you-might-not-need-an-effect/no-event-handler
    if (next === targetRef.current) return;

    targetRef.current = next;
    moveTo(next, GLIDE_TRANSITION);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only a new prop value moves the divider
  }, [controlledPosition]);

  const endGesture = () => {
    gestureRef.current = null;
    setIsDragging(false);
  };

  const startDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    if (gestureRef.current) gestureRef.current.pending = false;
    setIsDragging(true);
  };

  const pointerPosition = (event: React.PointerEvent<HTMLDivElement>) =>
    positionFromPointer(
      event.clientX,
      event.currentTarget.getBoundingClientRect(),
    );

  const contextValue = React.useMemo(
    () => ({ bend, mode, position: display }),
    [bend, mode, display],
  );

  return (
    <MotionFeatures>
      <ComparisonContext value={contextValue}>
        <div
          aria-disabled={disabled || undefined}
          aria-label={ariaLabel ?? t("comparison_slider")}
          aria-orientation="horizontal"
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={
            controlledPosition === undefined
              ? rounded
              : Math.round(clampPosition(controlledPosition))
          }
          aria-valuetext={`${
            controlledPosition === undefined
              ? rounded
              : Math.round(clampPosition(controlledPosition))
          }%`}
          className={cn(
            "group/comparison focus-visible:ring-ring/50 relative isolate w-full touch-pan-y overflow-hidden outline-none select-none focus-visible:ring-3",
            mode === "drag" && !disabled && "cursor-ew-resize",
            isDragging && "cursor-grabbing",
            disabled && "opacity-60",
            className,
          )}
          data-disabled={disabled || undefined}
          data-dragging={isDragging || undefined}
          data-slot="comparison"
          onKeyDown={event => {
            if (disabled) return;

            const next = positionFromKey(
              event.key,
              targetRef.current,
              event.shiftKey,
            );
            if (next === null) return;

            event.preventDefault();
            stopHint();
            commit(next, GLIDE_TRANSITION);
          }}
          onLostPointerCapture={endGesture}
          onPointerCancel={endGesture}
          onPointerDown={event => {
            if (mode !== "drag" || disabled) return;
            if (event.pointerType === "mouse" && event.button !== 0) return;

            stopHint();
            const pointer = pointerPosition(event);
            const current = position.get();
            const width = event.currentTarget.getBoundingClientRect().width;
            const isOnDivider =
              (Math.abs(pointer - current) / 100) * width <= GRAB_RADIUS;

            gestureRef.current = {
              offset: isOnDivider ? current - pointer : 0,
              pending: event.pointerType === "touch",
              pointerId: event.pointerId,
              startX: event.clientX,
              startY: event.clientY,
            };
            if (event.pointerType === "touch") return;

            startDrag(event);
            if (!isOnDivider) commit(pointer, GLIDE_TRANSITION);
          }}
          onPointerMove={event => {
            if (disabled) return;

            if (mode === "hover") {
              stopHint();
              commit(pointerPosition(event), FOLLOW_TRANSITION);

              return;
            }

            const gesture = gestureRef.current;
            if (gesture?.pointerId !== event.pointerId) return;

            if (gesture.pending) {
              const dx = Math.abs(event.clientX - gesture.startX);
              const dy = Math.abs(event.clientY - gesture.startY);
              if (Math.max(dx, dy) < TOUCH_SLOP) return;
              if (dy >= dx) {
                gestureRef.current = null;

                return;
              }

              startDrag(event);
            }

            commit(pointerPosition(event) + gesture.offset, FOLLOW_TRANSITION);
          }}
          onPointerUp={event => {
            const gesture = gestureRef.current;
            // A tap: glide to it, unless it landed on the divider.
            if (gesture?.pending && gesture.offset === 0) {
              commit(pointerPosition(event), GLIDE_TRANSITION);
            }

            endGesture();
          }}
          ref={node => {
            frameRef.current = node;
            if (typeof ref === "function") return ref(node);
            if (ref) ref.current = node;
          }}
          role="slider"
          tabIndex={disabled ? -1 : 0}
          {...props}
        />
      </ComparisonContext>
    </MotionFeatures>
  );
}

/**
 * One side of a {@link Comparison}, clipped along the divider. `position` is
 * `"left"` or `"right"`. Its child fills it with `object-cover`. Hidden from
 * screen readers, so describe the comparison in the slider's label.
 */
function ComparisonItem({
  className,
  position: side,
  ...props
}: React.ComponentProps<typeof m.div> & {
  position: "left" | "right";
}) {
  const { bend, position } = useComparison();
  const clipPath = useTransform<number, string>(
    [position, bend],
    ([value, curve]) => cutPolygon(side, value, curve),
  );

  return (
    <m.div
      aria-hidden="true"
      className={cn(
        "absolute inset-0 size-full *:size-full *:object-cover",
        className,
      )}
      data-slot="comparison-item"
      style={{ clipPath }}
      {...props}
    />
  );
}

/**
 * A small caption chip in the top corner of one side of a {@link Comparison},
 * like "Before" or "After". It fades out as the divider covers its side. Hidden
 * from screen readers; the slider's label carries the meaning.
 */
function ComparisonLabel({
  className,
  position: side,
  style,
  ...props
}: React.ComponentProps<typeof m.span> & {
  position: "left" | "right";
}) {
  const { position } = useComparison();
  const opacity = useTransform(
    position,
    side === "left" ? [8, 22] : [78, 92],
    side === "left" ? [0, 1] : [1, 0],
  );

  return (
    <m.span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute top-3 z-20 rounded-full bg-black/50 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm",
        side === "left" ? "left-3" : "right-3",
        className,
      )}
      data-slot="comparison-label"
      style={{ opacity, ...style }}
      {...props}
    />
  );
}

/**
 * The divider line and its round grip. The line bends with the divider's
 * speed. `children` replace the grip; the line stays.
 */
function ComparisonHandle({
  children,
  className,
  ...props
}: React.ComponentProps<typeof m.div>) {
  const { bend, mode, position } = useComparison();
  const x = useTransform(position, value => `${value}%`);
  const path = useTransform<number, string>(
    [position, bend],
    ([value, curve]) => dividerPath(value, curve),
  );

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10"
    >
      <svg
        className="absolute inset-0 size-full overflow-visible"
        preserveAspectRatio="none"
        viewBox="0 0 100 100"
      >
        <m.path
          className="ease-fluid stroke-black/15 stroke-4 transition-[stroke-width] duration-150 group-data-dragging/comparison:stroke-6 motion-reduce:transition-none"
          d={path}
          fill="none"
          vectorEffect="non-scaling-stroke"
        />
        <m.path
          className="ease-fluid stroke-white stroke-2 transition-[stroke-width] duration-150 group-data-dragging/comparison:stroke-3 motion-reduce:transition-none"
          d={path}
          data-slot="comparison-line"
          fill="none"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <m.div className="absolute inset-0" style={{ x }}>
        <m.div
          className={cn(
            "absolute inset-y-0 left-0 flex w-10 -translate-x-1/2 items-center justify-center",
            className,
          )}
          data-slot="comparison-handle"
          {...props}
        >
          {children ??
            (mode === "drag" && (
              <div className="bg-background text-foreground ring-foreground/10 ease-fluid flex size-10 items-center justify-center rounded-full shadow-md ring-1 transition-[scale,box-shadow] duration-150 group-hover/comparison:scale-104 group-data-dragging/comparison:scale-108 group-data-dragging/comparison:shadow-lg motion-reduce:transition-none">
                <ChevronLeftIcon
                  className="ease-fluid size-3.5 transition-transform duration-150 group-hover/comparison:-translate-x-px group-data-dragging/comparison:-translate-x-0.5 motion-reduce:transition-none"
                  strokeWidth={2.5}
                />
                <ChevronRightIcon
                  className="ease-fluid size-3.5 transition-transform duration-150 group-hover/comparison:translate-x-px group-data-dragging/comparison:translate-x-0.5 motion-reduce:transition-none"
                  strokeWidth={2.5}
                />
              </div>
            ))}
        </m.div>
      </m.div>
    </div>
  );
}

export { Comparison, ComparisonHandle, ComparisonItem, ComparisonLabel };
