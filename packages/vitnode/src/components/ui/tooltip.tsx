import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import { cn } from "cn";
import React from "react";

const TOOLTIP_OPEN_DELAY = 200;

/**
 * Tooltip look. `default` is frosted glass in the theme's popover color, with
 * an arrow; `card` is a solid popover surface without an arrow, for richer
 * content such as chart values.
 */
type TooltipVariant = "card" | "default";

// The blur sits on the popup itself so it fades in with it. A blur on a child
// layer is cut off while the popup's opacity animates and pops in at the end.
// --tooltip-fill is shared with the arrow; solid when transparency is reduced.
const TOOLTIP_VARIANT: Record<TooltipVariant, string> = {
  card: "bg-popover text-popover-foreground ring-foreground/10 shadow-md ring-1",
  default:
    "relative bg-(--tooltip-fill) text-popover-foreground ring-foreground/10 shadow-lg shadow-black/10 ring-1 backdrop-blur-lg backdrop-saturate-200 [--tooltip-fill:color-mix(in_oklab,var(--popover)_70%,transparent)] [@media(prefers-reduced-transparency:reduce)]:[--tooltip-fill:var(--popover)]",
};

/** The arrow under a `default` tooltip: a rounded tip in the popup's fill, with its hairline. */
const TooltipArrow = ({ className }: { className?: string }) => (
  <TooltipPrimitive.Arrow
    className={cn(
      "h-1.5 w-3 data-[side=bottom]:bottom-full data-[side=bottom]:rotate-180 data-[side=left]:left-full data-[side=left]:-translate-x-0.75 data-[side=left]:-rotate-90 data-[side=right]:right-full data-[side=right]:translate-x-0.75 data-[side=right]:rotate-90 data-[side=top]:top-full",
      className,
    )}
  >
    <svg
      aria-hidden="true"
      className="block size-full overflow-visible"
      viewBox="0 0 12 6"
    >
      {/* Covers the popup's ring where the arrow joins it. */}
      <rect className="fill-popover" height="1" width="11" x="0.5" y="0" />
      <path
        className="fill-(--tooltip-fill)"
        d="M0 0h12L7.06 5.06a1.5 1.5 0 0 1-2.12 0Z"
      />
      <path
        className="stroke-foreground/10 fill-none"
        d="M0 0l4.94 5.06a1.5 1.5 0 0 0 2.12 0L12 0"
      />
    </svg>
  </TooltipPrimitive.Arrow>
);

const TooltipDelayContext = React.createContext(TOOLTIP_OPEN_DELAY);

function TooltipProvider({
  delay = TOOLTIP_OPEN_DELAY,
  ...props
}: TooltipPrimitive.Provider.Props) {
  return (
    <TooltipDelayContext value={delay}>
      <TooltipPrimitive.Provider
        data-slot="tooltip-provider"
        delay={delay}
        {...props}
      />
    </TooltipDelayContext>
  );
}

/**
 * A tooltip (Base UI `Tooltip`). Opens after 200ms unless a
 * `TooltipProvider` or the trigger sets another `delay`.
 */
function Tooltip({ ...props }: TooltipPrimitive.Root.Props) {
  return <TooltipPrimitive.Root data-slot="tooltip" {...props} />;
}

/** The element that shows the {@link Tooltip} on hover or focus. */
function TooltipTrigger({ delay, ...props }: TooltipPrimitive.Trigger.Props) {
  const providerDelay = React.use(TooltipDelayContext);

  return (
    <TooltipPrimitive.Trigger
      data-slot="tooltip-trigger"
      delay={delay ?? providerDelay}
      {...props}
    />
  );
}

/**
 * The tooltip bubble, portaled. Defaults: above the trigger, centered, 8px
 * away, `default` variant (frosted glass, with an arrow).
 */
function TooltipContent({
  className,
  variant = "default",
  side = "top",
  sideOffset = 8,
  align = "center",
  alignOffset = 0,
  children,
  ...props
}: Pick<
  TooltipPrimitive.Positioner.Props,
  "align" | "alignOffset" | "side" | "sideOffset"
> &
  TooltipPrimitive.Popup.Props & {
    /** Surface style. @default "default" */
    variant?: TooltipVariant;
  }) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        className="isolate z-50"
        side={side}
        sideOffset={sideOffset}
      >
        <TooltipPrimitive.Popup
          className={cn(
            TOOLTIP_VARIANT[variant],
            "ease-fluid z-50 inline-flex w-fit max-w-[min(var(--container-xs),var(--available-width))] origin-(--transform-origin) items-center gap-1.5 rounded-lg px-3 py-2 text-xs transition-[opacity,scale] duration-150 has-data-[slot=kbd]:pe-1.5 data-ending-style:scale-90 data-ending-style:opacity-0 data-ending-style:duration-100 data-instant:transition-none data-starting-style:scale-90 data-starting-style:opacity-0 motion-reduce:transition-none",
            className,
          )}
          data-slot="tooltip-content"
          {...props}
        >
          {children}
          {variant === "default" && <TooltipArrow />}
        </TooltipPrimitive.Popup>
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  );
}

/**
 * A tooltip in one element: wraps `children` (the trigger) and shows `text`.
 * Inside a {@link TooltipGroup} with no extra props, it joins the group.
 */
function TooltipWithContent({
  children,
  text,
  ...props
}: Omit<React.ComponentProps<typeof TooltipContent>, "children"> & {
  children: React.ReactElement;
  text: React.ReactNode;
}) {
  const isInTooltipGroup = useIsInTooltipGroup();

  if (isInTooltipGroup && Object.keys(props).length === 0) {
    return <TooltipGroupTrigger content={text} render={children} />;
  }

  return (
    <Tooltip>
      <TooltipTrigger render={children} />

      <TooltipContent {...props}>{text}</TooltipContent>
    </Tooltip>
  );
}

type TooltipGroupHandle = TooltipPrimitive.Handle<React.ReactNode>;

const TooltipGroupContext = React.createContext<null | TooltipGroupHandle>(
  null,
);

const GLIDE =
  "duration-300 ease-fluid data-instant:transition-none motion-reduce:transition-none";

/**
 * Shares one tooltip between many triggers, so it glides from one to the next
 * instead of closing and reopening (e.g. a toolbar or chart points).
 * Positioning defaults: above, centered, 8px away, `default` variant.
 */
function TooltipGroup({
  children,
  side = "top",
  sideOffset = 8,
  align = "center",
  variant = "default",
}: Pick<TooltipPrimitive.Positioner.Props, "align" | "side" | "sideOffset"> & {
  children: React.ReactNode;
  /** Surface style. @default "default" */
  variant?: TooltipVariant;
}) {
  const [handle] = React.useState(() =>
    TooltipPrimitive.createHandle<React.ReactNode>(),
  );

  return (
    <TooltipGroupContext value={handle}>
      {children}
      <TooltipPrimitive.Root handle={handle}>
        {({ payload }) => (
          <TooltipPrimitive.Portal>
            <TooltipPrimitive.Positioner
              align={align}
              className={cn(
                "isolate z-50 h-(--positioner-height) w-(--positioner-width) max-w-(--available-width) transition-[top,left,right,bottom,transform]",
                GLIDE,
              )}
              side={side}
              sideOffset={sideOffset}
            >
              <TooltipPrimitive.Popup
                className={cn(
                  TOOLTIP_VARIANT[variant],
                  "h-(--popup-height,auto) w-(--popup-width,auto) max-w-xs origin-(--transform-origin) rounded-lg text-xs transition-[width,height,opacity,scale] data-ending-style:scale-90 data-ending-style:opacity-0 data-starting-style:scale-90 data-starting-style:opacity-0",
                  GLIDE,
                )}
                data-slot="tooltip-content"
              >
                <TooltipPrimitive.Viewport
                  className={cn(
                    "relative size-full overflow-clip px-3 py-2",
                    "**:data-current:w-[calc(var(--popup-width)-(--spacing(6)))] **:data-previous:w-[calc(var(--popup-width)-(--spacing(6)))]",
                    "**:data-current:transition-[translate,opacity] **:data-previous:transition-[translate,opacity]",
                    "**:data-current:duration-300 **:data-previous:duration-300 motion-reduce:**:data-current:transition-none motion-reduce:**:data-previous:transition-none",
                    "**:data-current:data-starting-style:opacity-0 data-[activation-direction~=left]:**:data-current:data-starting-style:-translate-x-1/2 data-[activation-direction~=right]:**:data-current:data-starting-style:translate-x-1/2",
                    "**:data-previous:data-ending-style:opacity-0 data-[activation-direction~=left]:**:data-previous:data-ending-style:translate-x-1/2 data-[activation-direction~=right]:**:data-previous:data-ending-style:-translate-x-1/2",
                  )}
                  data-slot="tooltip-viewport"
                >
                  {payload}
                </TooltipPrimitive.Viewport>
                {variant === "default" && (
                  <TooltipArrow
                    className={cn("transition-[left,top]", GLIDE)}
                  />
                )}
              </TooltipPrimitive.Popup>
            </TooltipPrimitive.Positioner>
          </TooltipPrimitive.Portal>
        )}
      </TooltipPrimitive.Root>
    </TooltipGroupContext>
  );
}

function useIsInTooltipGroup() {
  return React.use(TooltipGroupContext) !== null;
}

/**
 * A trigger inside a {@link TooltipGroup}; `content` is what the shared
 * tooltip shows for it.
 */
function TooltipGroupTrigger({
  content,
  delay,
  ...props
}: Omit<TooltipPrimitive.Trigger.Props, "content" | "handle" | "payload"> & {
  content: React.ReactNode;
}) {
  const handle = React.use(TooltipGroupContext);
  const providerDelay = React.use(TooltipDelayContext);

  return (
    <TooltipPrimitive.Trigger
      data-slot="tooltip-trigger"
      delay={delay ?? providerDelay}
      handle={handle ?? undefined}
      payload={content}
      {...props}
    />
  );
}

export {
  Tooltip,
  TooltipContent,
  TooltipGroup,
  TooltipGroupTrigger,
  TooltipProvider,
  TooltipTrigger,
  type TooltipVariant,
  TooltipWithContent,
  useIsInTooltipGroup,
};
