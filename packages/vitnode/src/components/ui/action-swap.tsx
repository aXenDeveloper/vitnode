import { cn } from "cn";
import { AnimatePresence, type Variants } from "motion/react";
import * as m from "motion/react-m";
import React from "react";

import { MotionFeatures } from "@/components/motion-features";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

import { Button, type ButtonProps } from "./button";
import {
  SWAP_BLUR,
  SWAP_EXIT,
  SWAP_FADE_VARIANTS,
  SWAP_SPRING,
  SwapTextFrame,
} from "./swap-text-frame";

// The old content slides up and out while the new content rises into its place.
const toRollVariants = (distance: number | string): Variants => ({
  initial: { opacity: 0, y: distance, filter: SWAP_BLUR },
  animate: {
    opacity: 1,
    y: typeof distance === "string" ? "0%" : 0,
    filter: "blur(0px)",
    transition: SWAP_SPRING,
  },
  exit: {
    opacity: 0,
    y: typeof distance === "string" ? `-${distance}` : -distance,
    filter: SWAP_BLUR,
    transition: SWAP_EXIT,
  },
});

const TEXT_VARIANTS = toRollVariants("90%");
const ICON_VARIANTS = toRollVariants(12);

interface ActionSwapIconProps {
  /** The icon for the current `value`. */
  children: React.ReactNode;
  className?: string;
  /** Identifies the current icon. A new value plays the swap. */
  value: string;
}

/**
 * Rolls to a new icon when `value` changes: the old one slides up and out while
 * the new one rises into the same spot, and a change mid-swap redirects instead of
 * restarting. Put it inside a `Button` in place of the bare icon. Decorative:
 * the button's label names the action. Reduced motion crossfades.
 *
 * @example
 * <Button onClick={toggle} variant="outline">
 *   <ActionSwapIcon value={pinned ? "unpin" : "pin"}>
 *     {pinned ? <PinOffIcon /> : <PinIcon />}
 *   </ActionSwapIcon>
 *   <ActionSwapText value={pinned ? "unpin" : "pin"}>
 *     {pinned ? t("unpin") : t("pin")}
 *   </ActionSwapText>
 * </Button>
 */
function ActionSwapIcon({ children, className, value }: ActionSwapIconProps) {
  const shouldReduceMotion = useReducedMotion();

  return (
    <MotionFeatures>
      <span
        aria-hidden="true"
        className={cn(
          "inline-grid shrink-0 place-items-center overflow-hidden *:col-start-1 *:row-start-1",
          className,
        )}
        data-slot="action-swap-icon"
      >
        <AnimatePresence initial={false}>
          <m.span
            animate="animate"
            className="inline-flex items-center justify-center"
            exit="exit"
            initial="initial"
            key={value}
            variants={shouldReduceMotion ? SWAP_FADE_VARIANTS : ICON_VARIANTS}
          >
            {children}
          </m.span>
        </AnimatePresence>
      </span>
    </MotionFeatures>
  );
}

interface ActionSwapTextProps {
  /** The label for the current `value`. */
  children: React.ReactNode;
  className?: string;
  /** Identifies the current label. A new value plays the swap. */
  value: string;
}

/**
 * Rolls to a new text label when `value` changes, and glides its width to the new
 * label so the surrounding button resizes smoothly instead of jumping. Screen
 * readers get the current label only, never both during the swap. Reduced
 * motion crossfades and snaps the width.
 */
function ActionSwapText({ children, className, value }: ActionSwapTextProps) {
  const shouldReduceMotion = useReducedMotion();

  return (
    <SwapTextFrame
      className={className}
      label={children}
      slot="action-swap-text"
      value={value}
    >
      <m.span
        animate="animate"
        aria-hidden="true"
        className="absolute start-0 top-0.5 inline-block whitespace-pre"
        exit="exit"
        initial="initial"
        key={value}
        variants={shouldReduceMotion ? SWAP_FADE_VARIANTS : TEXT_VARIANTS}
      >
        {children}
      </m.span>
    </SwapTextFrame>
  );
}

/** One state of an {@link ActionSwapButton}. */
interface ActionSwapItem {
  /** Accessible name while active. Needed for icon-only sizes. */
  ariaLabel?: string;
  /** Icon shown before the label while active. */
  icon?: React.ReactNode;
  /** Unique key of the state, passed to `onValueChange`. */
  id: string;
  /** Text shown while active. Hidden on icon sizes. */
  label: React.ReactNode;
}

/** Props of {@link ActionSwapButton}: every `Button` prop except `children`. */
type ActionSwapButtonProps = ButtonProps & {
  children?: never;
  /** Advance to the next item on each press, wrapping at the end. Defaults to `true`. */
  cycle?: boolean;
  /** The first item's id when uncontrolled. Defaults to the first item. */
  defaultValue?: string;
  /** The states the button steps through. */
  items: ActionSwapItem[];
  /** Called with the next item when a press advances the button. */
  onValueChange?: (value: string, item: ActionSwapItem) => void;
  /** The active item's id, for controlled use. */
  value?: string;
};

/**
 * A {@link Button} that steps through `items` on each press, rolling its icon
 * and label with {@link ActionSwapIcon} and {@link ActionSwapText}. Use it for
 * local toggles (play/pause, list/grid). When the state comes from the server,
 * put `ActionSwapIcon`/`ActionSwapText` inside a plain `Button` instead.
 * `event.preventDefault()` in your `onClick` skips the step.
 *
 * @example
 * <ActionSwapButton
 *   items={[
 *     { id: "play", icon: <PlayIcon />, label: t("play") },
 *     { id: "pause", icon: <PauseIcon />, label: t("pause") },
 *   ]}
 *   onValueChange={id => setPlaying(id === "pause")}
 *   variant="outline"
 * />
 */
function ActionSwapButton({
  cycle = true,
  defaultValue,
  items,
  onClick,
  onValueChange,
  value,
  ...props
}: ActionSwapButtonProps) {
  const [uncontrolledValue, setUncontrolledValue] = React.useState(
    defaultValue ?? items[0]?.id,
  );
  const activeIndex = Math.max(
    0,
    items.findIndex(item => item.id === (value ?? uncontrolledValue)),
  );
  const activeItem = items[activeIndex];
  if (!activeItem) return null;

  const iconOnly = props.size?.startsWith("icon");
  const hasIcon = items.some(item => item.icon !== undefined);

  return (
    <Button
      {...props}
      {...(activeItem.ariaLabel ? { "aria-label": activeItem.ariaLabel } : {})}
      onClick={event => {
        onClick?.(event);
        if (event.defaultPrevented || !cycle) return;

        const nextItem = items[(activeIndex + 1) % items.length];
        if (value === undefined) setUncontrolledValue(nextItem.id);
        onValueChange?.(nextItem.id, nextItem);
      }}
    >
      {hasIcon ? (
        <ActionSwapIcon value={activeItem.id}>{activeItem.icon}</ActionSwapIcon>
      ) : null}
      {iconOnly ? null : (
        <ActionSwapText value={activeItem.id}>
          {activeItem.label}
        </ActionSwapText>
      )}
    </Button>
  );
}

export {
  ActionSwapButton,
  type ActionSwapButtonProps,
  ActionSwapIcon,
  type ActionSwapIconProps,
  type ActionSwapItem,
  ActionSwapText,
  type ActionSwapTextProps,
};
