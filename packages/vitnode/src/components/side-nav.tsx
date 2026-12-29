import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";

import { glideSidebarIndicators } from "./ui/sidebar-glide";

/**
 * A vertical nav whose hover highlight glides between its items.
 * `variant="raised"` lifts the active item as a card, for a tinted sidebar.
 */
export const SideNav = ({
  children,
  className,
  glideActive = false,
  variant = "accent",
  ...props
}: React.ComponentProps<"nav"> & {
  /** Slide the active highlight between items when the selection changes. */
  glideActive?: boolean;
  variant?: "accent" | "raised";
}) => {
  const ref = React.useRef<HTMLElement>(null);

  React.useEffect(() => {
    if (!ref.current) return;

    return glideSidebarIndicators(ref.current, { glideActive });
  }, [glideActive]);

  return (
    <nav
      className={cn("group/side-nav relative text-sm", className)}
      ref={ref}
      {...props}
    >
      <span
        aria-hidden
        className={cn(
          "ease-fluid pointer-events-none absolute top-0 left-0 rounded-lg opacity-0 transition-[translate,width,height,opacity,scale] duration-200 data-hidden:duration-150 motion-safe:data-pressed:scale-98 motion-reduce:transition-opacity",
          variant === "raised" ? "bg-foreground/5" : "bg-accent/70",
        )}
        data-sidebar="hover-indicator"
      />
      <span
        aria-hidden
        className={cn(
          "ease-fluid pointer-events-none absolute top-0 left-0 rounded-lg opacity-0 shadow-xs inset-ring duration-200 motion-safe:data-pressed:scale-98 motion-reduce:transition-none",
          glideActive ? "transition-[translate,scale]" : "transition-[scale]",
          variant === "raised"
            ? "bg-card inset-ring-foreground/10 dark:bg-white/10"
            : "bg-accent inset-ring-border",
        )}
        data-sidebar="active-indicator"
      />
      {children}
    </nav>
  );
};

export const SideNavGroup = ({
  children,
  title,
}: {
  children: React.ReactNode;
  title?: string;
}) => (
  <div className="mt-6 flex flex-col first-of-type:mt-0">
    {title ? (
      <p className="text-muted-foreground mb-1.5 px-2.5 text-xs font-medium">
        {title}
      </p>
    ) : null}
    {children}
  </div>
);

export const SideNavList = ({ children }: { children: React.ReactNode }) => (
  <ul className="flex flex-col gap-0.5">{children}</ul>
);

export const SideNavLink = ({
  badge,
  count,
  icon: Icon,
  isActive,
  label,
  onNavigate,
  to,
}: {
  badge?: React.ReactNode;
  count?: number;
  icon: React.ComponentType<{ className?: string; weight?: "duotone" }>;
  isActive: boolean;
  label: string;
  onNavigate?: () => void;
  to: string;
}) => (
  <li>
    <Link
      activeOptions={{ exact: true, includeSearch: false }}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "focus-visible:outline-ring relative flex min-h-11 items-center gap-3 rounded-lg px-2.5 py-1.5 text-sm transition-[color,background-color,scale] focus-visible:outline-2 focus-visible:-outline-offset-2 motion-safe:active:scale-98 motion-reduce:transition-none md:pointer-fine:min-h-9",
        isActive
          ? "bg-accent text-accent-foreground inset-ring-border font-medium shadow-xs inset-ring"
          : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
        "group-data-glide/side-nav:bg-transparent group-data-glide/side-nav:shadow-none group-data-glide/side-nav:inset-ring-0 group-data-glide/side-nav:hover:bg-transparent group-data-glide/side-nav:active:scale-100",
      )}
      data-active={isActive ? "" : undefined}
      data-page-transition="fade"
      data-sidebar="menu-button"
      onClick={onNavigate}
      to={to}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" weight="duotone" />
      <span className="min-w-0 text-pretty wrap-anywhere">{label}</span>
      {badge ? <span className="ms-auto flex shrink-0">{badge}</span> : null}
      {!badge && count ? (
        <span className="ms-auto min-w-6 shrink-0 text-center text-xs tabular-nums">
          {count}
        </span>
      ) : null}
    </Link>
  </li>
);
