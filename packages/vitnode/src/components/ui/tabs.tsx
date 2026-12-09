import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import React from "react";

const INDICATOR_SWITCH_MS = 300;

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
          "group/tabs flex gap-2 data-[orientation=horizontal]:flex-col",
          className,
        )}
        data-orientation={orientation}
        data-slot="tabs"
        defaultValue={defaultValue}
        onValueChange={(nextValue, eventDetails) => {
          setUncontrolledValue(nextValue);
          onValueChange?.(nextValue, eventDetails);
        }}
        orientation={orientation}
        value={value}
        {...props}
      />
    </TabsSelectionContext>
  );
}

const tabsListVariants = cva(
  "group/tabs-list relative inline-flex w-fit items-center justify-center-safe rounded-lg p-0.75 text-muted-foreground group-data-[orientation=horizontal]/tabs:h-9 group-data-[orientation=vertical]/tabs:h-fit group-data-[orientation=vertical]/tabs:flex-col data-[variant=line]:rounded-none",
  {
    variants: {
      variant: {
        default: "bg-muted ring-foreground/5 ring-1",
        line: "gap-1 bg-transparent",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function TabsIndicator({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Indicator>) {
  const selectedValue = React.use(TabsSelectionContext);
  const [previousValue, setPreviousValue] = React.useState(selectedValue);
  const [isSwitching, setIsSwitching] = React.useState(false);

  if (!Object.is(previousValue, selectedValue)) {
    setPreviousValue(selectedValue);
    setIsSwitching(true);
  }

  React.useEffect(() => {
    if (!isSwitching) return;
    const timeout = window.setTimeout(() => {
      setIsSwitching(false);
    }, INDICATOR_SWITCH_MS);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [isSwitching, previousValue]);

  return (
    <TabsPrimitive.Indicator
      className={cn(
        "pointer-events-none absolute top-0 left-0 h-(--active-tab-height) w-(--active-tab-width) translate-x-(--active-tab-left) translate-y-(--active-tab-top) rounded-md",
        "ease-fluid duration-300 motion-reduce:transition-none",
        isSwitching ? "transition-[translate,width,height]" : "transition-none",
        "group-data-[variant=default]/tabs-list:bg-card dark:group-data-[variant=default]/tabs-list:bg-input group-data-[variant=default]/tabs-list:ring-foreground/10 dark:group-data-[variant=default]/tabs-list:ring-foreground/15 group-data-[variant=default]/tabs-list:shadow-sm group-data-[variant=default]/tabs-list:ring-1",
        "after:bg-foreground after:absolute after:opacity-0 group-data-[orientation=horizontal]/tabs:after:inset-x-0 group-data-[orientation=horizontal]/tabs:after:-bottom-1.25 group-data-[orientation=horizontal]/tabs:after:h-0.5 group-data-[orientation=vertical]/tabs:after:inset-y-0 group-data-[orientation=vertical]/tabs:after:-end-1 group-data-[orientation=vertical]/tabs:after:w-0.5 group-data-[variant=line]/tabs-list:after:opacity-100",
        className,
      )}
      data-slot="tabs-indicator"
      renderBeforeHydration
      {...props}
    />
  );
}

interface TabsHover {
  height: number;
  isGliding: boolean;
  isInside: boolean;
  left: number;
  top: number;
  width: number;
}

const hoveredTabOf = (target: EventTarget, list: HTMLElement) => {
  const tab =
    target instanceof Element
      ? target.closest<HTMLElement>('[data-slot="tabs-trigger"]')
      : null;

  return tab && list.contains(tab) && !tab.hasAttribute("data-disabled")
    ? tab
    : null;
};

type TabsListProps = React.ComponentProps<typeof TabsPrimitive.List>;

/**
 * The hover highlight: fades in under the first tab the mouse reaches, then
 * glides to each next one until the mouse leaves the list.
 */
function useTabsHover({
  onPointerLeave,
  onPointerOver,
}: Pick<TabsListProps, "onPointerLeave" | "onPointerOver">): {
  hover: TabsHover | undefined;
  listProps: Required<Pick<TabsListProps, "onPointerLeave" | "onPointerOver">>;
} {
  const [hover, setHover] = React.useState<TabsHover>();

  return {
    hover,
    listProps: {
      onPointerLeave: event => {
        setHover(previous => previous && { ...previous, isInside: false });
        onPointerLeave?.(event);
      },
      onPointerOver: event => {
        onPointerOver?.(event);
        if (event.pointerType !== "mouse") return;
        const tab = hoveredTabOf(event.target, event.currentTarget);
        // Gaps and padding between tabs keep the highlight where it is.
        if (!tab) return;
        setHover(previous => ({
          height: tab.offsetHeight,
          isGliding: previous?.isInside ?? false,
          isInside: true,
          left: tab.offsetLeft,
          top: tab.offsetTop,
          width: tab.offsetWidth,
        }));
      },
    },
  };
}

function TabsHoverIndicator({ hover }: { hover: TabsHover | undefined }) {
  return (
    <span
      aria-hidden
      className={cn(
        "bg-foreground/5 pointer-events-none absolute top-0 left-0 rounded-md",
        "ease-fluid duration-200 motion-reduce:transition-opacity",
        hover?.isGliding
          ? "transition-[translate,width,height,opacity]"
          : "transition-opacity",
        hover?.isInside ? "opacity-100" : "opacity-0",
      )}
      data-slot="tabs-hover-indicator"
      style={
        hover && {
          height: hover.height,
          translate: `${hover.left}px ${hover.top}px`,
          width: hover.width,
        }
      }
    />
  );
}

/**
 * The row of tab buttons with an animated indicator, and a hover highlight
 * that glides between tabs. `variant`: `default` (pill on a muted background)
 * or `line` (underline).
 */
function TabsList({
  children,
  className,
  onPointerLeave,
  onPointerOver,
  variant = "default",
  ...props
}: TabsListProps & VariantProps<typeof tabsListVariants>) {
  const { hover, listProps } = useTabsHover({ onPointerLeave, onPointerOver });

  return (
    <TabsPrimitive.List
      className={cn(tabsListVariants({ variant }), className)}
      data-slot="tabs-list"
      data-variant={variant}
      {...listProps}
      {...props}
    >
      <TabsHoverIndicator hover={hover} />
      <TabsIndicator />
      {children}
    </TabsPrimitive.List>
  );
}

/** One tab button. */
function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Tab>) {
  return (
    <TabsPrimitive.Tab
      className={cn(
        "text-foreground/60 hover:text-foreground focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:outline-ring dark:text-muted-foreground dark:hover:text-foreground ease-fluid relative inline-flex h-full flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap transition-[color,scale] duration-150 group-data-[orientation=vertical]/tabs:w-full group-data-[orientation=vertical]/tabs:justify-start focus-visible:ring-3 focus-visible:outline-1 active:scale-97 disabled:pointer-events-none disabled:opacity-50 has-data-[icon=inline-end]:pe-1.5 has-data-[icon=inline-start]:ps-1.5 aria-disabled:pointer-events-none aria-disabled:opacity-50 pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-2 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        "data-active:text-foreground dark:data-active:text-foreground",
        className,
      )}
      data-slot="tabs-trigger"
      {...props}
    />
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
        "ease-fluid -m-2 box-content overflow-hidden p-2 transition-[height] duration-300 motion-reduce:transition-none",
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
        "focus-visible:ring-ring/50 flex-1 rounded-md text-sm outline-none focus-visible:ring-3",
        "ease-fluid transition-[opacity,translate] duration-300",
        "data-ending-style:absolute data-ending-style:inset-x-0 data-ending-style:top-0",
        "data-ending-style:opacity-0 data-starting-style:opacity-0",
        "motion-safe:data-ending-style:data-[activation-direction=right]:-translate-x-8 motion-safe:data-starting-style:data-[activation-direction=right]:translate-x-8",
        "motion-safe:data-ending-style:data-[activation-direction=left]:translate-x-8 motion-safe:data-starting-style:data-[activation-direction=left]:-translate-x-8",
        "motion-safe:data-ending-style:data-[activation-direction=down]:-translate-y-8 motion-safe:data-starting-style:data-[activation-direction=down]:translate-y-8",
        "motion-safe:data-ending-style:data-[activation-direction=up]:translate-y-8 motion-safe:data-starting-style:data-[activation-direction=up]:-translate-y-8",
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
