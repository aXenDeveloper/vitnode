import { cn } from "cn";

import { NewTabIndicator } from "@/components/new-tab-indicator";

import type { HeaderNavItem } from "./header-nav";

import { MobileNavIcon, MobileNavLink } from "./mobile-nav/mobile-nav-parts";
import { useIsNavHrefActive } from "./use-is-nav-href-active";

const rowClassName =
  "flex min-h-9 w-full items-center gap-2.5 rounded-lg px-3 text-start text-sm font-medium transition-colors duration-150 hover:bg-accent aria-[current=page]:bg-accent aria-[current=page]:text-foreground";

/**
 * The site's menus as a vertical list, for a sidebar: each item with its icon,
 * its children indented below it. The current page is marked with
 * `aria-current`.
 */
export const VerticalNav = ({
  className,
  label,
  navigation,
}: {
  className?: string;
  /** The landmark's accessible name. */
  label: string;
  navigation: HeaderNavItem[];
}) => {
  const isActive = useIsNavHrefActive();
  const currentFor = (href: string) => (isActive(href) ? "page" : undefined);

  if (navigation.length === 0) return null;

  return (
    <nav aria-label={label} className={className}>
      <ul className="flex flex-col gap-0.5">
        {navigation.map(item => (
          <li className="flex flex-col gap-0.5" key={item.id}>
            <MobileNavLink
              aria-current={currentFor(item.href)}
              className={rowClassName}
              data-nav-id={item.id}
              item={item}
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
    </nav>
  );
};
