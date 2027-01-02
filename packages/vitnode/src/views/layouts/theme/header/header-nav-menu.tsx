import { mergeProps } from "@base-ui/react/merge-props";
import { CaretDownIcon, ListIcon } from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";
import { flushSync } from "react-dom";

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
import { NavigationFeature, NavIcon } from "./nav-feature";
import { NavPreviewContext } from "./nav-preview-context";
import {
  NavSiblingsContext,
  useIsNavHrefActive,
} from "./use-is-nav-href-active";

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

const CHEVRON_HIT_PADDING = 4;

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

const HeaderNavDropdownLink = ({
  item,
  grouped,
}: {
  item: HeaderNavChildItem;
  grouped?: boolean;
}) => {
  const isActive = useIsNavHrefActive();
  const isPreview = React.use(NavPreviewContext);

  if (item.presentation?.type === "featured") {
    return (
      <NavigationMenuLink
        active={isActive(item.href)}
        className="group/feature min-w-0 items-stretch rounded-lg p-0 focus-visible:z-10 in-data-[slot=navigation-menu-content]:focus-visible:outline-offset-1"
        data-nav-id={item.id}
        render={navLinkRender(item, isPreview)}
      >
        <NavigationFeature item={item} />
      </NavigationMenuLink>
    );
  }
  return (
    <NavigationMenuLink
      active={isActive(item.href)}
      className={cn(
        "items-start wrap-anywhere",
        grouped && "h-full gap-3 p-3 pointer-coarse:min-h-11",
        grouped && !item.description && "items-center",
      )}
      data-nav-id={item.id}
      render={navLinkRender(item, isPreview)}
    >
      <NavIcon
        className={cn(
          "text-muted-foreground shrink-0",
          grouped ? "size-9 rounded-lg border p-2" : "mt-0.5 size-4",
        )}
        icon={item.icon}
        isActive={isActive(item.href)}
      />

      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium">{item.label}</span>
        {item.description ? (
          <span
            className={cn(
              "text-muted-foreground leading-relaxed text-pretty",
              !grouped && "text-xs",
            )}
          >
            {item.description}
          </span>
        ) : null}
      </span>
    </NavigationMenuLink>
  );
};

const DropdownList = ({
  items,
  grouped = false,
  heading,
}: {
  items: HeaderNavChildItem[];
  grouped?: boolean;
  heading?: string;
}) => (
  <ul
    aria-label={heading}
    className={cn(
      "grid content-start gap-1",
      grouped && items.length > 3 && "@[30rem]/group:grid-cols-2",
    )}
  >
    {items.map(child => (
      <li className="min-w-0" key={child.id}>
        <HeaderNavDropdownLink grouped={grouped} item={child} />
      </li>
    ))}
  </ul>
);

interface DropdownGroup {
  heading?: string;
  items: HeaderNavChildItem[];
}

/** The first featured item, and the rest split at every item that starts a group. */
const groupDropdownItems = (items: HeaderNavChildItem[]) => {
  const groups: DropdownGroup[] = [];
  let feature: HeaderNavChildItem | undefined;
  for (const child of items) {
    const layout = child.presentation;
    if (layout?.type === "featured" && !feature) {
      feature = child;
      continue;
    }
    const previous = groups.at(-1);
    if (layout?.type === "group" || !previous) {
      groups.push({
        heading: layout?.type === "group" ? layout.heading : undefined,
        items: [child],
      });
    } else {
      previous.items.push(child);
    }
  }

  return { feature, groups };
};

const DropdownGroupPanel = ({ group }: { group: DropdownGroup }) => (
  <div
    className={cn(
      "@container/group flex min-w-0 flex-col gap-2 rounded-lg border p-2",
      group.items.length > 3 ? "flex-[2_1_32rem]" : "flex-[1_1_16rem]",
    )}
  >
    {group.heading ? (
      <div className="text-muted-foreground mx-2 border-b py-2 text-sm font-medium wrap-anywhere">
        {group.heading}
      </div>
    ) : null}
    <DropdownList grouped heading={group.heading} items={group.items} />
  </div>
);

const HeaderDropdown = ({ items }: { items: HeaderNavChildItem[] }) => {
  if (!items.some(child => child.presentation)) {
    return (
      <div className="w-64 max-w-[calc(100vw-3rem)]">
        <DropdownList items={items} />
      </div>
    );
  }

  const { feature, groups } = groupDropdownItems(items);
  // Allow long groups a second column. Cap the popup at four columns and
  // wrap the groups first so the card stays alongside them on smaller screens.
  const columns = groups.reduce(
    (count, group) => count + (group.items.length > 3 ? 2 : 1),
    feature ? 1 : 0,
  );

  return (
    <div
      className={cn(
        "@container/dropdown max-w-[calc(100vw-3rem)]",
        columns === 1 && "w-72",
        columns === 2 && "w-xl",
        columns === 3 && "w-4xl",
        columns >= 4 && "w-6xl",
      )}
    >
      <div className="flex flex-col gap-2 @xl/dropdown:flex-row">
        {groups.length > 0 ? (
          <div className="flex min-w-0 flex-1 flex-wrap gap-2">
            {groups.map(group => (
              <DropdownGroupPanel group={group} key={group.items[0].id} />
            ))}
          </div>
        ) : null}
        {feature ? (
          <div
            className={cn(
              "flex min-w-0 *:flex-1",
              groups.length > 0 && "@xl/dropdown:w-64",
            )}
          >
            <HeaderNavDropdownLink item={feature} />
          </div>
        ) : null}
      </div>
    </div>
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

      <NavigationMenuContent
        className="max-h-(--available-height) overflow-y-auto overscroll-contain"
        data-page-transition="fade"
      >
        <HeaderDropdown items={item.items} />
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
        className="text-muted-foreground hover:text-foreground data-active:text-foreground data-popup-open:text-foreground gap-2 @max-[7rem]/header-nav:size-11 @max-[7rem]/header-nav:gap-0 @max-[7rem]/header-nav:[&>[data-slot=navigation-menu-chevron]]:hidden"
        data-active={hasActiveItem || undefined}
      >
        <ListIcon aria-hidden className="size-5 @[7rem]/header-nav:hidden" />
        <span className="@max-[7rem]/header-nav:sr-only">{label}</span>
      </NavigationMenuTrigger>

      <NavigationMenuContent
        className="max-h-(--available-height) overflow-y-auto overscroll-contain"
        data-page-transition="fade"
      >
        <ul className="flex w-64 max-w-[calc(100vw-3rem)] flex-col gap-1">
          {items.map(item => (
            <li className="flex flex-col gap-1" key={item.id}>
              <HeaderNavDropdownLink item={item} />

              {item.items?.length ? (
                <ul className="ms-4 flex flex-col gap-1 border-s ps-2">
                  {item.items.map(child => (
                    <li key={child.id}>
                      {child.presentation?.type === "group" ? (
                        <div className="text-muted-foreground px-2 py-1 text-sm font-medium wrap-anywhere">
                          {child.presentation.heading}
                        </div>
                      ) : null}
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
        "@container/header-nav relative hidden min-w-0 flex-1 sm:flex",
        !isMeasured && "h-9 items-start overflow-clip",
        className,
      )}
      ref={containerRef}
    >
      <NavigationMenu>
        <NavSiblingsContext value={navigation}>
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
        </NavSiblingsContext>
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
