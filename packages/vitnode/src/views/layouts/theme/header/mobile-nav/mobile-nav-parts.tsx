import { CaretDownIcon } from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";

import { NewTabIndicator } from "@/components/new-tab-indicator";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { DynamicIcon } from "@/components/ui/dynamic-icon";
import { isExternalNavigationHref } from "@/lib/navigation";

import type {
  HeaderNavChildItem,
  HeaderNavIcon,
  HeaderNavItem,
} from "../header-nav";

import { NavigationFeature } from "../nav-feature";
import { NavPreviewContext } from "../nav-preview-context";
import { useIsNavHrefActive } from "../use-is-nav-href-active";

export const MobileNavIcon = ({
  className,
  icon: Icon,
  label,
}: {
  className?: string;
  icon: HeaderNavIcon | undefined;
  label: string;
}) => {
  if (typeof Icon === "string")
    return <DynamicIcon className={className} name={Icon} />;
  if (Icon) return <Icon aria-hidden className={className} weight="duotone" />;

  return (
    <span
      aria-hidden
      className={cn(
        "grid place-items-center rounded-md border border-current text-xs leading-none font-semibold",
        className,
      )}
    >
      {label.trim().charAt(0).toLocaleUpperCase()}
    </span>
  );
};

export const MobileNavLink = ({
  children,
  item,
  onNavigate,
  ...props
}: Omit<React.ComponentProps<"a">, "href" | "rel" | "target"> & {
  item: Pick<HeaderNavChildItem, "href" | "isOpenInNewTab">;
  onNavigate?: () => void;
}) => {
  const isPreview = React.use(NavPreviewContext);
  const target = item.isOpenInNewTab ? "_blank" : undefined;
  const rel = item.isOpenInNewTab ? "noopener noreferrer" : undefined;

  if (isPreview) {
    return (
      <a
        href={item.href}
        onClick={event => {
          event.preventDefault();
          onNavigate?.();
        }}
        {...props}
      >
        {children}
      </a>
    );
  }

  if (isExternalNavigationHref(item.href)) {
    return (
      <a
        href={item.href}
        onClick={onNavigate}
        rel={rel}
        target={target}
        {...props}
      >
        {children}
      </a>
    );
  }

  return (
    <Link
      onClick={onNavigate}
      rel={rel}
      target={target}
      to={item.href}
      {...props}
    >
      {children}
    </Link>
  );
};

/** Menu items with their icons, each item's children indented below it. */
export const MobileNavItemList = ({
  navigation,
  onNavigate,
  rowClassName,
}: {
  navigation: HeaderNavItem[];
  onNavigate?: () => void;
  rowClassName: string;
}) => {
  const isActive = useIsNavHrefActive();
  const currentFor = (href: string) => (isActive(href) ? "page" : undefined);

  return (
    <ul className="flex flex-col gap-0.5">
      {navigation.map(item => {
        const parent = (
          <MobileNavLink
            aria-current={currentFor(item.href)}
            className={cn(rowClassName, "min-w-0 flex-1")}
            data-nav-id={item.id}
            item={item}
            onNavigate={onNavigate}
          >
            <MobileNavIcon
              className={cn(
                "text-muted-foreground size-5 shrink-0",
                isActive(item.href) && "text-primary",
              )}
              icon={item.icon}
              label={item.label}
            />
            <span className="min-w-0 flex-1 py-1.5 text-pretty wrap-anywhere">
              {item.label}
            </span>
            {item.isOpenInNewTab ? <NewTabIndicator /> : null}
          </MobileNavLink>
        );
        const links = item.items?.length ? (
          <ul className="ms-5 flex flex-col gap-0.5 border-s ps-2">
            {item.items.map(child => (
              <li key={child.id}>
                {child.presentation?.type === "group" ? (
                  <div className="text-foreground mx-3 border-b py-2 text-sm font-semibold wrap-anywhere">
                    {child.presentation.heading}
                  </div>
                ) : null}
                <MobileNavLink
                  aria-current={currentFor(child.href)}
                  className={cn(
                    rowClassName,
                    "text-muted-foreground",
                    child.presentation?.type === "featured" && "px-0 py-1",
                  )}
                  data-nav-id={child.id}
                  item={child}
                  onNavigate={onNavigate}
                >
                  {child.presentation?.type === "featured" ? (
                    <NavigationFeature item={child} />
                  ) : (
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5 py-2 text-pretty wrap-anywhere">
                      <span className="text-foreground">{child.label}</span>
                      {child.description ? (
                        <span className="leading-relaxed font-normal">
                          {child.description}
                        </span>
                      ) : null}
                    </span>
                  )}
                  {child.isOpenInNewTab ? <NewTabIndicator /> : null}
                </MobileNavLink>
              </li>
            ))}
          </ul>
        ) : null;
        if (!onNavigate || !item.items?.some(child => child.presentation)) {
          return (
            <li className="flex flex-col gap-0.5" key={item.id}>
              {parent}
              {links}
            </li>
          );
        }

        return (
          <Collapsible
            defaultOpen={item.items.some(child => isActive(child.href))}
            key={item.id}
            render={<li />}
          >
            <div className="flex items-center">
              {parent}
              <CollapsibleTrigger
                aria-label={item.label}
                className="group/submenu hover:bg-accent active:bg-accent focus-visible:outline-ring flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:-outline-offset-2"
              >
                <CaretDownIcon
                  aria-hidden
                  className="ease-fluid size-4 transition-transform duration-200 group-focus-visible/submenu:transition-none group-data-panel-open/submenu:rotate-180 motion-reduce:transition-none"
                />
              </CollapsibleTrigger>
            </div>
            <CollapsibleContent className="grid grid-rows-[1fr] transition-[grid-template-rows,opacity] duration-200 ease-in-out data-ending-style:grid-rows-[0fr] data-ending-style:opacity-0 data-ending-style:duration-150 data-starting-style:grid-rows-[0fr] data-starting-style:opacity-0 motion-reduce:transition-opacity">
              <div className="min-h-0 overflow-hidden">{links}</div>
            </CollapsibleContent>
          </Collapsible>
        );
      })}
    </ul>
  );
};
