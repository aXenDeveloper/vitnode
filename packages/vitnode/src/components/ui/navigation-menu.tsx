import { NavigationMenu as NavigationMenuPrimitive } from "@base-ui/react/navigation-menu";
import { CaretDownIcon } from "@phosphor-icons/react/ssr";
import { cva } from "class-variance-authority";
import { cn } from "cn";
import React from "react";

import { popupExitEaseClassName, popupSurfaceClassName } from "./menu-styles";

function NavigationMenu({
  className,
  children,
  align = "start",
  ...props
}: NavigationMenuPrimitive.Root.Props &
  Pick<NavigationMenuPrimitive.Positioner.Props, "align">) {
  return (
    <NavigationMenuPrimitive.Root
      className={cn(
        "group/navigation-menu relative flex max-w-max flex-1 items-center justify-center",
        className,
      )}
      data-slot="navigation-menu"
      {...props}
    >
      {children}
      <NavigationMenuPositioner align={align} />
    </NavigationMenuPrimitive.Root>
  );
}

const HIGHLIGHT_SELECTOR =
  '[data-slot="navigation-menu-trigger"], [data-slot="navigation-menu-link"]';
const OPEN_TRIGGER_SELECTOR =
  '[data-slot="navigation-menu-trigger"][data-popup-open]';
const ACTIVE_LINK_SELECTOR =
  ':is([data-slot="navigation-menu-link"], [data-slot="navigation-menu-trigger"])[data-active]:not([data-slot="navigation-menu-content"] *)';

function NavigationMenuList({
  className,
  children,
  onFocus,
  onPointerLeave,
  onPointerOver,
  ref,
  ...props
}: React.ComponentProps<typeof NavigationMenuPrimitive.List>) {
  const listRef = React.useRef<HTMLUListElement | null>(null);
  const highlightRef = React.useRef<HTMLSpanElement>(null);
  const pointerInsideRef = React.useRef(false);

  const moveHighlightTo = React.useCallback((item: HTMLElement) => {
    const list = listRef.current;
    const highlight = highlightRef.current;
    if (!list || !highlight) return;

    const listBox = list.getBoundingClientRect();
    const itemBox = item.getBoundingClientRect();
    const instant =
      highlight.dataset.visible === undefined || item.matches(":focus-visible");

    if (instant) highlight.dataset.instant = "";

    highlight.style.height = `${itemBox.height.toString()}px`;
    highlight.style.top = `${(itemBox.top - listBox.top).toString()}px`;
    highlight.style.translate = `${(itemBox.left - listBox.left).toString()}px`;
    highlight.style.width = `${itemBox.width.toString()}px`;

    if (instant) {
      highlight.getBoundingClientRect();
      delete highlight.dataset.instant;
    }

    highlight.dataset.visible = "";
  }, []);

  const hideHighlight = React.useCallback(() => {
    const highlight = highlightRef.current;
    if (highlight) delete highlight.dataset.visible;
  }, []);

  const itemUnder = (target: EventTarget | null) => {
    const list = listRef.current;
    if (!list || !(target instanceof Element)) return null;

    const item = target.closest<HTMLElement>(HIGHLIGHT_SELECTOR);

    return item && list.contains(item) ? item : null;
  };

  const settleHighlight = React.useCallback(() => {
    const list = listRef.current;
    const resting =
      list?.querySelector<HTMLElement>(OPEN_TRIGGER_SELECTOR) ??
      list?.querySelector<HTMLElement>(ACTIVE_LINK_SELECTOR);

    if (resting) {
      moveHighlightTo(resting);

      return;
    }

    hideHighlight();
  }, [hideHighlight, moveHighlightTo]);

  React.useEffect(() => {
    const list = listRef.current;
    if (!list) return;

    const settleWhenIdle = () => {
      if (!pointerInsideRef.current) settleHighlight();
    };

    const attributes = new MutationObserver(settleWhenIdle);
    attributes.observe(list, {
      attributeFilter: ["data-active", "data-popup-open"],
      attributes: true,
      subtree: true,
    });

    const resize = new ResizeObserver(settleWhenIdle);
    resize.observe(list);

    return () => {
      attributes.disconnect();
      resize.disconnect();
    };
  }, [settleHighlight]);

  return (
    <NavigationMenuPrimitive.List
      className={cn(
        "group relative flex flex-1 list-none items-center justify-center gap-(--navigation-menu-gap) [--navigation-menu-gap:--spacing(1)]",
        className,
      )}
      data-slot="navigation-menu-list"
      onFocus={event => {
        const item = itemUnder(event.target);
        if (item) moveHighlightTo(item);
        onFocus?.(event);
      }}
      onPointerLeave={event => {
        pointerInsideRef.current = false;
        settleHighlight();
        onPointerLeave?.(event);
      }}
      onPointerOver={event => {
        if (event.pointerType !== "touch") {
          pointerInsideRef.current = true;
          const item = itemUnder(event.target);
          if (item) moveHighlightTo(item);
        }
        onPointerOver?.(event);
      }}
      ref={node => {
        listRef.current = node;
        if (typeof ref === "function") return ref(node);
        if (ref) ref.current = node;
      }}
      {...props}
    >
      <span
        aria-hidden
        className="bg-accent ease-fluid pointer-events-none absolute top-0 left-0 rounded-md opacity-0 transition-[translate,width,height,opacity] duration-200 data-instant:transition-none data-visible:opacity-100 motion-reduce:transition-none"
        data-slot="navigation-menu-highlight"
        ref={highlightRef}
      />
      {children}
    </NavigationMenuPrimitive.List>
  );
}

function NavigationMenuItem({
  className,
  ...props
}: React.ComponentProps<typeof NavigationMenuPrimitive.Item>) {
  return (
    <NavigationMenuPrimitive.Item
      className={cn("relative", className)}
      data-slot="navigation-menu-item"
      {...props}
    />
  );
}

const navigationMenuTriggerStyle = cva(
  "group/navigation-menu-trigger relative inline-flex h-9 w-max items-center justify-center rounded-md px-3 py-2 text-sm font-medium ease-fluid transition-[color,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 data-popup-open:after:absolute data-popup-open:after:inset-y-0 data-popup-open:after:-inset-x-(--navigation-menu-gap) data-popup-open:after:content-['']",
);

function NavigationMenuTrigger({
  className,
  children,
  ...props
}: NavigationMenuPrimitive.Trigger.Props) {
  return (
    <NavigationMenuPrimitive.Trigger
      className={cn(navigationMenuTriggerStyle(), "group", className)}
      data-slot="navigation-menu-trigger"
      {...props}
    >
      {children}{" "}
      <CaretDownIcon
        aria-hidden="true"
        className="ease-fluid relative top-px ms-1 size-3 shrink-0 transition-transform duration-200 group-data-popup-open/navigation-menu-trigger:rotate-180 motion-reduce:transition-none"
        data-slot="navigation-menu-chevron"
      />
    </NavigationMenuPrimitive.Trigger>
  );
}

function NavigationMenuContent({
  className,
  keepMounted = true,
  ...props
}: NavigationMenuPrimitive.Content.Props) {
  return (
    <NavigationMenuPrimitive.Content
      className={cn(
        "ease-fluid h-full w-full p-2 transition-[opacity,transform,translate] duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 data-ending-style:data-[activation-direction=left]:translate-x-[50%] data-starting-style:data-[activation-direction=left]:translate-x-[-50%] data-ending-style:data-[activation-direction=right]:translate-x-[-50%] data-starting-style:data-[activation-direction=right]:translate-x-[50%] motion-reduce:transition-none",
        className,
      )}
      data-slot="navigation-menu-content"
      keepMounted={keepMounted}
      {...props}
    />
  );
}

function NavigationMenuPositioner({
  className,
  side = "bottom",
  sideOffset = 8,
  align = "start",
  alignOffset = 0,
  collisionPadding = 16,
  ...props
}: NavigationMenuPrimitive.Positioner.Props) {
  return (
    <NavigationMenuPrimitive.Portal>
      <NavigationMenuPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        className={cn(
          "ease-fluid isolate z-50 h-(--positioner-height) w-(--positioner-width) max-w-(--available-width) transition-[top,left,right,bottom] duration-200 data-instant:transition-none motion-reduce:transition-none",
          className,
        )}
        collisionPadding={collisionPadding}
        side={side}
        sideOffset={sideOffset}
        {...props}
      >
        <NavigationMenuPrimitive.Popup
          className={cn(
            popupSurfaceClassName,
            "ease-fluid relative h-(--popup-height) w-(--popup-width) origin-(--transform-origin) overflow-hidden rounded-xl transition-[opacity,scale,width,height] duration-(--motion-popup-enter) outline-none data-ending-style:scale-96 data-ending-style:opacity-0 data-ending-style:duration-(--motion-popup-exit) data-starting-style:scale-96 data-starting-style:opacity-0 motion-reduce:transition-none",
            popupExitEaseClassName,
          )}
        >
          <NavigationMenuPrimitive.Viewport className="relative size-full overflow-hidden" />
        </NavigationMenuPrimitive.Popup>
      </NavigationMenuPrimitive.Positioner>
    </NavigationMenuPrimitive.Portal>
  );
}

function NavigationMenuLink({
  className,
  ...props
}: NavigationMenuPrimitive.Link.Props) {
  return (
    <NavigationMenuPrimitive.Link
      className={cn(
        "ease-fluid focus-visible:outline-ring in-data-[slot=navigation-menu-content]:hover:bg-accent in-data-[slot=navigation-menu-content]:hover:text-accent-foreground in-data-[slot=navigation-menu-content]:data-active:bg-muted in-data-[slot=navigation-menu-content]:data-active:text-foreground relative flex items-center gap-2 rounded-md p-2 text-sm transition-[color,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 in-data-[slot=navigation-menu-content]:focus-visible:-outline-offset-2 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      data-slot="navigation-menu-link"
      {...props}
    />
  );
}

function NavigationMenuIndicator({
  className,
  ...props
}: React.ComponentProps<typeof NavigationMenuPrimitive.Icon>) {
  return (
    <NavigationMenuPrimitive.Icon
      className={cn(
        "top-full z-1 flex h-1.5 items-end justify-center overflow-hidden",
        className,
      )}
      data-slot="navigation-menu-indicator"
      {...props}
    >
      <div className="bg-border relative top-[60%] h-2 w-2 rotate-45 rounded-ss-sm shadow-md" />
    </NavigationMenuPrimitive.Icon>
  );
}

export {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuIndicator,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuPositioner,
  NavigationMenuTrigger,
  navigationMenuTriggerStyle,
};
