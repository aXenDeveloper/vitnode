import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";

import { NewTabIndicator } from "@/components/new-tab-indicator";
import { DynamicIcon } from "@/components/ui/dynamic-icon";
import { isExternalNavigationHref } from "@/lib/navigation";

import type {
  HeaderNavChildItem,
  HeaderNavIcon,
  HeaderNavItem,
} from "../header-nav";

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
      {navigation.map(item => (
        <li className="flex flex-col gap-0.5" key={item.id}>
          <MobileNavLink
            aria-current={currentFor(item.href)}
            className={rowClassName}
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
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            {item.isOpenInNewTab ? <NewTabIndicator /> : null}
          </MobileNavLink>

          {item.items?.length ? (
            <ul className="ms-5 flex flex-col gap-0.5 border-s ps-2">
              {item.items.map(child => (
                <li key={child.id}>
                  <MobileNavLink
                    aria-current={currentFor(child.href)}
                    className={cn(rowClassName, "text-muted-foreground")}
                    data-nav-id={child.id}
                    item={child}
                    onNavigate={onNavigate}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {child.label}
                    </span>
                    {child.isOpenInNewTab ? <NewTabIndicator /> : null}
                  </MobileNavLink>
                </li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ul>
  );
};
