import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import React from "react";

const TabsSelectionContext = React.createContext<unknown>(undefined);

/**
 * Tabbed content (Base UI `Tabs`); `orientation` defaults to `horizontal`.
 * The indicator slides only when the selected tab changes; a tab that resizes
 * on its own (a count that grows) moves it instantly.
 */
function Tabs({
  className,
  defaultValue,
  onValueChange,
  orientation = "horizontal",
  value,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  const [uncontrolledValue, setUncontrolledValue] =
    React.useState<unknown>(defaultValue);

  return (
    <TabsSelectionContext
      value={value === undefined ? uncontrolledValue : value}
    >
      <TabsPrimitive.Root
        className={cn(
          "group/tabs flex min-w-0 gap-2 data-[orientation=horizontal]:flex-col",
          className,
        )}
        data-orientation={orientation}
        data-slot="tabs"
        defaultValue={defaultValue}
        onValueChange={(nextValue, eventDetails) => {
          onValueChange?.(nextValue, eventDetails);
          if (value === undefined && !eventDetails.isCanceled) {
            setUncontrolledValue(nextValue);
          }
        }}
        orientation={orientation}
        value={value}
        {...props}
      />
    </TabsSelectionContext>
  );
}

/** Shared track styles for segmented and underlined tab lists. */
const tabsListVariants = cva(
  "group/tabs-list text-muted-foreground no-scrollbar supports-[animation-timeline:scroll()]:scroll-fade-x relative inline-flex overflow-x-auto overscroll-x-contain w-fit max-w-full items-center justify-center-safe data-[orientation=horizontal]:h-9 data-[orientation=vertical]:h-fit data-[orientation=vertical]:flex-col pointer-coarse:data-[orientation=horizontal]:h-11",
  {
    variants: {
      variant: {
        default: "bg-muted rounded-lg p-0.75",
        line: "gap-5 bg-transparent",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

/** The active segment or underline. Already rendered by `TabsList`. */
function TabsIndicator({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Indicator>) {
  return (
    <TabsPrimitive.Indicator
      className={cn(
        "pointer-events-none absolute top-(--active-tab-top) left-(--active-tab-left) h-(--active-tab-height) w-(--active-tab-width) origin-top-left rounded-md",
        "group-data-[variant=default]/tabs-list:bg-card dark:group-data-[variant=default]/tabs-list:bg-input group-data-[variant=default]/tabs-list:shadow-segment",
        "group-data-[variant=line]/tabs-list:after:bg-foreground group-data-[variant=line]/tabs-list:after:absolute data-[orientation=horizontal]:after:inset-x-0 data-[orientation=horizontal]:after:bottom-0 data-[orientation=horizontal]:after:h-0.5 data-[orientation=horizontal]:after:rounded-t-full data-[orientation=vertical]:after:inset-y-0 data-[orientation=vertical]:after:end-0 data-[orientation=vertical]:after:w-0.5 data-[orientation=vertical]:after:rounded-s-full",
        className,
      )}
      data-slot="tabs-indicator"
      renderBeforeHydration
      {...props}
    />
  );
}

type TabsListProps = React.ComponentProps<typeof TabsPrimitive.List>;

// A tab can also render a route link. Dragging must never follow those links.
const tabButtonAt = (target: EventTarget | null, list: HTMLElement) => {
  const button =
    target instanceof Element
      ? target.closest<HTMLButtonElement>('button[data-slot="tabs-trigger"]')
      : null;

  return button?.closest('[role="tablist"]') === list &&
    !button.hasAttribute("data-disabled")
    ? button
    : null;
};

/**
 * A segmented track or a `line` underline. Drag the selected button to
 * switch panels. Links and disabled tabs are never activated by dragging.
 */
function TabsList({
  activateOnFocus,
  children,
  className,
  onPointerDown,
  onPointerMove,
  variant = "default",
  ...props
}: TabsListProps & VariantProps<typeof tabsListVariants>) {
  const indicator = React.useRef<HTMLSpanElement>(null);
  const lastDragTarget = React.useRef<HTMLButtonElement | null>(null);
  const selectedValue = React.use(TabsSelectionContext);

  const previous = React.useRef<HTMLElement | null>(null);
  const movement = React.useRef<Animation | undefined>(undefined);

  React.useLayoutEffect(() => {
    const node = indicator.current;
    const list = node?.parentElement;
    if (!node || !list) return;
    const active = list.querySelector<HTMLElement>('[role="tab"][data-active]');
    const from = previous.current;
    previous.current = active;
    if (!active || active === from) return;

    if (list.scrollWidth > list.clientWidth) {
      // Only scroll the track, never the surrounding page or dialog.
      const start = active.offsetLeft - list.scrollLeft;
      const end = start + active.offsetWidth - list.clientWidth;
      list.scrollLeft += Math.min(start, 0) || Math.max(end, 0);
    }

    if (
      !from?.isConnected ||
      active.matches(":focus-visible") ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      movement.current?.cancel();
      return;
    }

    // Base UI has already positioned the indicator at its destination. Carry
    // any unfinished transform over when a drag crosses several tabs at once.
    const live =
      movement.current?.playState === "running"
        ? new DOMMatrixReadOnly(getComputedStyle(node).transform)
        : undefined;
    movement.current?.cancel();
    const before = from.getBoundingClientRect();
    const after = active.getBoundingClientRect();
    if (!before.width || !before.height || !after.width || !after.height)
      return;
    const x = before.left - after.left + (live?.e ?? 0);
    const y = before.top - after.top + (live?.f ?? 0);
    const sx = (before.width / after.width) * (live?.a ?? 1);
    const sy = (before.height / after.height) * (live?.d ?? 1);
    movement.current = node.animate?.(
      [
        { transform: `translate(${x}px, ${y}px) scale(${sx}, ${sy})` },
        { transform: "none" },
      ],
      { duration: 220, easing: "cubic-bezier(0.4, 0, 0.2, 1)" },
    );
  }, [selectedValue]);

  return (
    <TabsPrimitive.List
      activateOnFocus={activateOnFocus}
      className={cn(tabsListVariants({ variant }), className)}
      data-slot="tabs-list"
      data-variant={variant}
      onPointerDown={event => {
        onPointerDown?.(event);
        if (event.defaultPrevented || !event.isPrimary || event.button !== 0) {
          return;
        }
        const tab = tabButtonAt(event.target, event.currentTarget);
        lastDragTarget.current = tab;
        if (tab?.hasAttribute("data-active")) {
          tab.setPointerCapture(event.pointerId);
        }
      }}
      onPointerMove={event => {
        onPointerMove?.(event);
        const list = event.currentTarget;
        if (event.defaultPrevented || !event.isPrimary || event.buttons !== 1) {
          return;
        }
        const origin = tabButtonAt(event.target, list);
        const dragging =
          list.hasPointerCapture(event.pointerId) ||
          (origin?.hasAttribute("data-active") &&
            origin.hasPointerCapture(event.pointerId));
        if (!dragging) return;

        const target = tabButtonAt(
          list.ownerDocument.elementFromPoint(event.clientX, event.clientY),
          list,
        );
        if (!target || target === lastDragTarget.current) return;
        lastDragTarget.current = target;
        if (target.hasAttribute("data-active")) return;

        // Move capture off the original button so releasing cannot reselect it.
        list.setPointerCapture(event.pointerId);
        target.focus({ preventScroll: true });
        if (!activateOnFocus) target.click();
      }}
      {...props}
    >
      {children}
      {/* Base UI’s pre-hydration script needs the active button in the DOM. */}
      <TabsIndicator ref={indicator} />
    </TabsPrimitive.List>
  );
}

/** One tab button. Plain text labels reserve their selected width. */
function TabsTrigger({
  children,
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Tab>) {
  return (
    <TabsPrimitive.Tab
      className={cn(
        "group/tab text-muted-foreground hover:text-foreground data-active:text-foreground focus-visible:outline-ring ease-fluid relative z-1 inline-flex h-full flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1 text-sm font-medium whitespace-nowrap transition-colors duration-150 select-none group-has-focus-visible/tabs-list:transition-none focus-visible:outline-2 focus-visible:-outline-offset-2 disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50",
        "data-[orientation=vertical]:w-full data-[orientation=vertical]:justify-start pointer-coarse:min-h-9.5 pointer-coarse:data-[orientation=horizontal]:before:absolute pointer-coarse:data-[orientation=horizontal]:before:inset-x-0 pointer-coarse:group-data-[variant=default]/tabs-list:data-[orientation=horizontal]:before:-inset-y-0.75 pointer-coarse:data-[orientation=vertical]:min-h-11 [&:is(button)[data-orientation=horizontal][data-active]]:touch-pan-y [&:is(button)[data-orientation=vertical][data-active]]:touch-pan-x",
        "group-data-[variant=line]/tabs-list:rounded-sm group-data-[variant=line]/tabs-list:px-0.5 has-data-[icon=inline-end]:pe-2.5 has-data-[icon=inline-start]:ps-2.5 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      data-slot="tabs-trigger"
      {...props}
    >
      {typeof children === "string" ? (
        <span className="inline-grid justify-items-center *:col-start-1 *:row-start-1 *:transition-opacity *:duration-150 group-has-focus-visible/tabs-list:*:transition-none motion-reduce:*:transition-none">
          <span className="group-data-active/tab:opacity-0">{children}</span>
          <span
            aria-hidden
            className="font-semibold opacity-0 group-data-active/tab:opacity-100 after:content-[attr(data-label)]"
            data-label={children}
          />
        </span>
      ) : (
        children
      )}
    </TabsPrimitive.Tab>
  );
}

/**
 * Wraps the {@link TabsContent} panels and animates the height between tabs.
 * Optional; without it, panels change height instantly.
 */
function TabsPanels({
  children,
  className,
  ...props
}: React.ComponentProps<"div">) {
  const contentRef = React.useRef<HTMLDivElement>(null);
  const [size, setSize] = React.useState<{
    height: number;
    isSwitchingTab: boolean;
  }>();

  React.useEffect(() => {
    const content = contentRef.current;
    if (!content) return;

    let activePanel = content.querySelector(
      '[data-slot="tabs-content"]:not([hidden])',
    );

    const observer = new ResizeObserver(() => {
      const panel = content.querySelector(
        '[data-slot="tabs-content"]:not([hidden])',
      );
      const isSwitchingTab =
        panel !== activePanel ||
        !!content.querySelector(
          '[data-slot="tabs-content"][data-starting-style],[data-slot="tabs-content"][data-ending-style]',
        );
      activePanel = panel;

      setSize({
        height: content.getBoundingClientRect().height,
        isSwitchingTab,
      });
    });
    observer.observe(content);

    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <div
      className={cn(
        "-m-2 box-content overflow-hidden p-2 transition-[height] duration-200 ease-in-out group-has-[[role=tab]:focus-visible]/tabs:transition-none motion-reduce:transition-none",
        className,
      )}
      data-slot="tabs-panels"
      style={{
        height: size?.height,
        transitionDuration: size?.isSwitchingTab ? undefined : "0s",
      }}
      {...props}
    >
      <div className="relative" ref={contentRef}>
        {children}
      </div>
    </div>
  );
}

/**
 * One tab's panel. Slides in from the side it was activated from, unless the
 * user prefers reduced motion.
 */
function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Panel>) {
  return (
    <TabsPrimitive.Panel
      className={cn(
        "focus-visible:outline-ring flex-1 rounded-md text-sm focus-visible:outline-2 focus-visible:outline-offset-2",
        "ease-fluid transition-[opacity,translate] duration-200 group-has-[[role=tab]:focus-visible]/tabs:transition-none data-ending-style:duration-150 motion-reduce:duration-150",
        "data-ending-style:absolute data-ending-style:inset-x-0 data-ending-style:top-0",
        "data-ending-style:opacity-0 data-starting-style:opacity-0",
        "motion-safe:data-ending-style:data-[activation-direction=right]:-translate-x-1.5 motion-safe:data-starting-style:data-[activation-direction=right]:translate-x-1.5",
        "motion-safe:data-ending-style:data-[activation-direction=left]:translate-x-1.5 motion-safe:data-starting-style:data-[activation-direction=left]:-translate-x-1.5",
        "motion-safe:data-ending-style:data-[activation-direction=down]:-translate-y-1.5 motion-safe:data-starting-style:data-[activation-direction=down]:translate-y-1.5",
        "motion-safe:data-ending-style:data-[activation-direction=up]:translate-y-1.5 motion-safe:data-starting-style:data-[activation-direction=up]:-translate-y-1.5",
        className,
      )}
      data-slot="tabs-content"
      {...props}
    />
  );
}

export {
  Tabs,
  TabsContent,
  TabsIndicator,
  TabsList,
  tabsListVariants,
  TabsPanels,
  TabsTrigger,
};
