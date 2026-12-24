import { Avatar as AvatarPrimitive } from "@base-ui/react/avatar";
import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";

import { MotionFeatures } from "@/components/motion-features";

import {
  Tooltip,
  TooltipContent,
  TooltipGroup,
  TooltipGroupTrigger,
  TooltipTrigger,
  useIsInTooltipGroup,
} from "./tooltip";

/**
 * A round user avatar. `size` is `"sm"`, `"default"` or `"lg"` (24, 32 and 40
 * px); defaults to `"default"`.
 */
function Avatar({
  className,
  size = "default",
  ...props
}: React.ComponentProps<typeof AvatarPrimitive.Root> & {
  size?: "default" | "lg" | "sm";
}) {
  return (
    <AvatarPrimitive.Root
      className={cn(
        "group/avatar after:border-foreground/10 bg-muted text-foreground relative flex size-8 shrink-0 rounded-full select-none after:pointer-events-none after:absolute after:inset-0 after:rounded-full after:border data-[size=lg]:size-10 data-[size=sm]:size-6",
        className,
      )}
      data-size={size}
      data-slot="avatar"
      {...props}
    />
  );
}

/** The avatar's image. */
function AvatarImage({
  className,
  ...props
}: React.ComponentProps<typeof AvatarPrimitive.Image>) {
  return (
    <AvatarPrimitive.Image
      className={cn(
        "ease-fluid aspect-square size-full rounded-full object-cover transition-opacity duration-200 data-starting-style:opacity-0 motion-reduce:transition-none",
        className,
      )}
      data-slot="avatar-image"
      {...props}
    />
  );
}

/** Shown while the image loads or when it fails, e.g. initials. */
function AvatarFallback({
  className,
  ...props
}: React.ComponentProps<typeof AvatarPrimitive.Fallback>) {
  return (
    <AvatarPrimitive.Fallback
      className={cn(
        "bg-muted text-muted-foreground flex size-full items-center justify-center rounded-full text-xs font-medium group-data-[size=lg]/avatar:text-sm",
        className,
      )}
      data-slot="avatar-fallback"
      {...props}
    />
  );
}

/** A small status dot on the avatar's edge. */
function AvatarBadge({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "bg-primary text-primary-foreground ring-background absolute end-0 bottom-0 z-10 inline-flex items-center justify-center rounded-full bg-blend-color ring-2 select-none",
        "group-data-[size=sm]/avatar:size-2 group-data-[size=sm]/avatar:[&>svg]:hidden",
        "group-data-[size=default]/avatar:size-2.5 group-data-[size=default]/avatar:[&>svg]:size-2",
        "group-data-[size=lg]/avatar:size-3 group-data-[size=lg]/avatar:[&>svg]:size-2",
        className,
      )}
      data-slot="avatar-badge"
      {...props}
    />
  );
}

/** Overlapping avatars in a row, sharing one tooltip group. */
function AvatarGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <TooltipGroup>
      <div
        className={cn(
          "group/avatar-group *:data-[slot=avatar]:ring-background flex *:not-first:-ms-2 *:data-[slot=avatar]:ring-2",
          className,
        )}
        data-slot="avatar-group"
        {...props}
      />
    </TooltipGroup>
  );
}

const AVATAR_LIFT_TRANSITION = {
  type: "spring",
  duration: 0.3,
  bounce: 0.15,
} as const;

/**
 * One avatar in an {@link AvatarGroup}. With a `label`, it becomes focusable
 * and shows the label as a tooltip; it lifts on hover and focus unless reduced
 * motion is on.
 */
function AvatarGroupItem({
  children,
  className,
  label,
}: {
  children: React.ReactNode;
  className?: string;
  label?: React.ReactNode;
}) {
  const shouldReduceMotion = useReducedMotion();
  const isInTooltipGroup = useIsInTooltipGroup();
  const lift = shouldReduceMotion ? undefined : { y: "-25%" };

  const item = (
    <m.div
      className={cn(
        "*:data-[slot=avatar]:ring-background focus-visible:outline-ring relative rounded-full hover:z-10 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 *:data-[slot=avatar]:ring-2",
        className,
      )}
      data-slot="avatar-group-item"
      tabIndex={label ? 0 : undefined}
      transition={AVATAR_LIFT_TRANSITION}
      whileFocus={lift}
      whileHover={lift}
      whileTap={lift}
    >
      {children}
    </m.div>
  );

  if (!label) return <MotionFeatures>{item}</MotionFeatures>;

  if (isInTooltipGroup) {
    return (
      <MotionFeatures>
        <TooltipGroupTrigger content={label} render={item} />
      </MotionFeatures>
    );
  }

  return (
    <MotionFeatures>
      <Tooltip>
        <TooltipTrigger render={item} />
        <TooltipContent sideOffset={8}>{label}</TooltipContent>
      </Tooltip>
    </MotionFeatures>
  );
}

/**
 * A "+N" bubble for the avatars a group leaves out, sized to match the group.
 */
function AvatarGroupCount({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "bg-muted text-muted-foreground ring-background relative flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-medium tabular-nums ring-2 group-has-data-[size=lg]/avatar-group:size-10 group-has-data-[size=sm]/avatar-group:size-6 [&>svg]:size-4 group-has-data-[size=lg]/avatar-group:[&>svg]:size-5 group-has-data-[size=sm]/avatar-group:[&>svg]:size-3",
        className,
      )}
      data-slot="avatar-group-count"
      {...props}
    />
  );
}

export {
  Avatar,
  AvatarBadge,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarGroupItem,
  AvatarImage,
};
