import { mergeProps } from "@base-ui/react/merge-props";
import { CaretDownIcon } from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";
import { flushSync } from "react-dom";

import { DynamicIcon } from "@/components/ui/dynamic-icon";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  navigationMenuTriggerStyle,
} from "@/components/ui/navigation-menu";
import { isExternalNavigationHref } from "@/lib/navigation";

import type {
  HeaderNavChildItem,
  HeaderNavIcon,
  HeaderNavItem,
} from "./header-nav";

import { visibleHeaderNavCount } from "./header-nav";
import { NavPreviewContext } from "./nav-preview-context";
import { useIsNavHrefActive } from "./use-is-nav-href-active";

type NavLinkRenderProps = React.HTMLAttributes<HTMLElement> & {
  ref?: React.Ref<HTMLElement>;
};

/**
 * Anchors are rendered by function so their children are passed explicitly:
 * a bare `<a />` render element gets the item's label only at runtime, which
 * screen-reader lint rules (and readers of the code) cannot see.
 */
const navLinkRender = (
  { href, isOpenInNewTab }: Pick<HeaderNavItem, "href" | "isOpenInNewTab">,
  isPreview = false,
) => {
  const target = isOpenInNewTab ? "_blank" : undefined;
  const rel = isOpenInNewTab ? "noopener noreferrer" : undefined;

  if (isPreview) {
    return ({ children, ref, ...props }: NavLinkRenderProps) => (
      <a
        {...mergeProps<"a">(props, {
          href,
          onClick: event => {
            event.preventDefault();
          },
        })}
        ref={ref as React.Ref<HTMLAnchorElement>}
      >
        {children}
      </a>
    );
  }

  if (isExternalNavigationHref(href)) {
    return ({ children, ref, ...props }: NavLinkRenderProps) => (
      <a
        {...props}
        href={href}
        ref={ref as React.Ref<HTMLAnchorElement>}
        rel={rel}
        target={target}
      >
        {children}
      </a>
    );
  }

  return <Link rel={rel} target={target} to={href} />;
};

/**
 * Whether a click landed on the chevron rather than on the rest of the item.
 *
 * Measured rather than read off `event.target`: a parent is one anchor - a
 * chevron of its own would be a button inside a link - and while the dropdown
 * is open the trigger covers itself with a pseudo-element that bridges the gap
 * to the popup, so every click reports the anchor as its target.
 *
 * A keyboard "click" carries no coordinates, lands at the origin, and so
 * follows the link, which is what Enter on a link should do.
 */
const CHEVRON_HIT_PADDING = 4;

const isChevronClick = (event: React.MouseEvent<HTMLElement>): boolean => {
  const chevron = event.currentTarget.querySelector(
    '[data-slot="navigation-menu-chevron"]',
  );
  if (!chevron) return false;

  const { bottom, left, right, top } = chevron.getBoundingClientRect();

  return (
    event.clientX >= left - CHEVRON_HIT_PADDING &&
    event.clientX <= right + CHEVRON_HIT_PADDING &&
    event.clientY >= top - CHEVRON_HIT_PADDING &&
    event.clientY <= bottom + CHEVRON_HIT_PADDING
  );
};

// The active item's icon takes the primary color; the label does not.
const NavIcon = ({
  className: classNameProp,
  icon: Icon,
  isActive,
}: {
  className?: string;
  icon: HeaderNavIcon | undefined;
  isActive?: boolean;
}) => {
  const className = cn(classNameProp, isActive && "text-primary");

  return typeof Icon === "string" ? (
    <DynamicIcon className={className} name={Icon} />
  ) : Icon ? (
    <Icon aria-hidden className={className} weight="duotone" />
  ) : null;
};

const HeaderNavDropdownLink = ({ item }: { item: HeaderNavChildItem }) => {
  const isActive = useIsNavHrefActive();
  const isPreview = React.use(NavPreviewContext);

  return (
    <NavigationMenuLink
      active={isActive(item.href)}
      className="items-start"
      data-nav-id={item.id}
      render={navLinkRender(item, isPreview)}
    >
      <NavIcon
        className="text-muted-foreground mt-0.5 size-4 shrink-0"
        icon={item.icon}
        isActive={isActive(item.href)}
      />

      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium">{item.label}</span>
        {item.description ? (
          <span className="text-muted-foreground text-xs leading-relaxed text-pretty">
            {item.description}
          </span>
        ) : null}
      </span>
    </NavigationMenuLink>
  );
};

const HeaderNavEntry = ({ item }: { item: HeaderNavItem }) => {
  const isActive = useIsNavHrefActive();
  const isPreview = React.use(NavPreviewContext);

  if (!item.items?.length) {
    return (
      <NavigationMenuItem>
        <NavigationMenuLink
          active={isActive(item.href)}
          className={cn(
            navigationMenuTriggerStyle(),
            "text-muted-foreground hover:text-foreground data-active:text-foreground gap-2",
          )}
          data-nav-id={item.id}
          render={navLinkRender(item, isPreview)}
        >
          <NavIcon
            className="size-4"
            icon={item.icon}
            isActive={isActive(item.href)}
          />
          {item.label}
        </NavigationMenuLink>
      </NavigationMenuItem>
    );
  }

  return (
    <NavigationMenuItem>
      {/* A parent is a destination as well as a dropdown: it opens on hover and
          follows its own href on click. */}
      <NavigationMenuTrigger
        className="text-muted-foreground hover:text-foreground data-active:text-foreground data-popup-open:text-foreground gap-2"
        data-active={isActive(item.href) || undefined}
        data-nav-id={item.id}
        nativeButton={false}
        onClickCapture={event => {
          if (isChevronClick(event)) event.preventDefault();
        }}
        render={navLinkRender(item, isPreview)}
        // It navigates, so it is announced as the link it is. `aria-expanded`
        // is allowed on a link and still says the dropdown is there.
        role="link"
      >
        <NavIcon
          className="size-4"
          icon={item.icon}
          isActive={isActive(item.href)}
        />
        {item.label}
      </NavigationMenuTrigger>

      <NavigationMenuContent data-page-transition="fade">
        <ul className="flex w-64 flex-col gap-1">
          {item.items.map(child => (
            <li key={child.id}>
              <HeaderNavDropdownLink item={child} />
            </li>
          ))}
        </ul>
      </NavigationMenuContent>
    </NavigationMenuItem>
  );
};

const HeaderNavMoreEntry = ({
  items,
  label,
}: {
  items: HeaderNavItem[];
  label: string;
}) => {
  const isActive = useIsNavHrefActive();
  const hasActiveItem = items.some(
    item =>
      isActive(item.href) || item.items?.some(child => isActive(child.href)),
  );

  return (
    <NavigationMenuItem>
      <NavigationMenuTrigger
        className="text-muted-foreground hover:text-foreground data-active:text-foreground data-popup-open:text-foreground gap-2"
        data-active={hasActiveItem || undefined}
      >
        {label}
      </NavigationMenuTrigger>

      <NavigationMenuContent data-page-transition="fade">
        <ul className="flex w-64 flex-col gap-1">
          {items.map(item => (
            <li className="flex flex-col gap-1" key={item.id}>
              <HeaderNavDropdownLink item={item} />

              {item.items?.length ? (
                <ul className="ms-4 flex flex-col gap-1 border-s ps-2">
                  {item.items.map(child => (
                    <li key={child.id}>
                      <HeaderNavDropdownLink item={child} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      </NavigationMenuContent>
    </NavigationMenuItem>
  );
};

const MeasuredNavLabel = ({
  hasDropdown,
  icon,
  label,
}: {
  hasDropdown: boolean;
  icon?: HeaderNavIcon;
  label: string;
}) => (
  <span className={cn(navigationMenuTriggerStyle(), "gap-2")}>
    <NavIcon className="size-4" icon={icon} />
    {label}
    {hasDropdown ? (
      <>
        {" "}
        <CaretDownIcon aria-hidden className="ms-1 size-3 shrink-0" />
      </>
    ) : null}
  </span>
);

const MEASURE_ITEM_SELECTOR = '[data-nav-measure="item"]';
const MEASURE_MORE_SELECTOR = '[data-nav-measure="more"]';

const useVisibleNavCount = (navigation: HeaderNavItem[]) => {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const measureRef = React.useRef<HTMLDivElement>(null);
  const [visibleCount, setVisibleCount] = React.useState<null | number>(null);

  React.useLayoutEffect(() => {
    const container = containerRef.current;
    const measure = measureRef.current;
    if (!container || !measure) return;

    const widthOf = (element: Element | null) =>
      element?.getBoundingClientRect().width ?? 0;

    const measureVisibleCount = () => {
      const availableWidth = container.clientWidth;
      if (availableWidth === 0) return null;

      return visibleHeaderNavCount({
        availableWidth,
        gap: Number.parseFloat(getComputedStyle(measure).columnGap) || 0,
        itemWidths: [...measure.querySelectorAll(MEASURE_ITEM_SELECTOR)].map(
          widthOf,
        ),
        moreWidth: widthOf(measure.querySelector(MEASURE_MORE_SELECTOR)),
      });
    };

    const initialCount = measureVisibleCount();
    if (initialCount !== null) setVisibleCount(initialCount);

    const resize = new ResizeObserver(() => {
      const count = measureVisibleCount();
      if (count === null) return;

      flushSync(() => {
        setVisibleCount(count);
      });
    });
    resize.observe(container);
    resize.observe(measure);

    return () => {
      resize.disconnect();
    };
  }, [navigation]);

  return { containerRef, measureRef, visibleCount };
};

export const HeaderNavMenu = ({
  className,
  moreLabel,
  navigation,
}: {
  className?: string;
  moreLabel: string;
  navigation: HeaderNavItem[];
}) => {
  const { containerRef, measureRef, visibleCount } =
    useVisibleNavCount(navigation);
  const visibleItems =
    visibleCount === null ? navigation : navigation.slice(0, visibleCount);
  const overflowItems =
    visibleCount === null ? [] : navigation.slice(visibleCount);
  const isMeasured = visibleCount !== null;

  return (
    <div
      className={cn(
        "relative hidden min-w-0 flex-1 sm:flex",
        !isMeasured && "h-9 items-start overflow-clip",
        className,
      )}
      ref={containerRef}
    >
      <NavigationMenu>
        <NavigationMenuList
          className={cn(!isMeasured && "flex-wrap justify-start")}
        >
          {visibleItems.map(item => (
            <HeaderNavEntry item={item} key={item.id} />
          ))}
          {overflowItems.length > 0 ? (
            <HeaderNavMoreEntry items={overflowItems} label={moreLabel} />
          ) : null}
        </NavigationMenuList>
      </NavigationMenu>

      <div
        aria-hidden
        className="pointer-events-none invisible absolute inset-0 overflow-hidden"
        inert
      >
        <div className="flex w-max gap-1" ref={measureRef}>
          {navigation.map(item => (
            <span data-nav-measure="item" key={item.id}>
              <MeasuredNavLabel
                hasDropdown={Boolean(item.items?.length)}
                icon={item.icon}
                label={item.label}
              />
            </span>
          ))}
          <span data-nav-measure="more">
            <MeasuredNavLabel hasDropdown label={moreLabel} />
          </span>
        </div>
      </div>
    </div>
  );
};
