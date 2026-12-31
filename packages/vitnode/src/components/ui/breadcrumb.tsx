import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { CaretRightIcon, DotsThreeIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

/** One level in a breadcrumb trail, ordered from the root to the current page. */
export interface BreadcrumbEntry {
  /** Destination for a parent link. Ignored for the current page. */
  href?: string;
  /** Decorative icon before the label. */
  icon?: React.ReactNode;
  /** Full label, including text that may be truncated in the row. */
  label: string;
  /** Handles a parent link click, or makes a parent without an href a button. */
  onClick?: React.MouseEventHandler<HTMLAnchorElement | HTMLButtonElement>;
}

interface TrailProps {
  /** The final item always identifies the current page. */
  items: readonly BreadcrumbEntry[];
  /** Maximum visible slots, including the overflow menu. Defaults to 4, minimum 3. */
  maxItems?: number;
  /** A chevron (default), a slash or custom decorative content. */
  separator?: React.ReactNode;
}

/**
 * A navigation landmark. Supply items for a responsive, single-line trail or
 * compose a BreadcrumbList as children for custom route groups.
 * @example
 * <Breadcrumb items={[{ label: "Docs", href: "/docs" }, { label: "UI" }]} />
 */
export const Breadcrumb = ({
  children,
  className,
  items,
  maxItems,
  separator,
  ...props
}: Partial<TrailProps> & React.ComponentProps<"nav">) => {
  const t = useTranslations("core.global");
  if (items?.length === 0) return null;

  return (
    <nav
      aria-label={t("breadcrumb")}
      className={cn("min-w-0", items && "w-full", className)}
      data-slot="breadcrumb"
      {...props}
    >
      {items ? (
        <BreadcrumbTrail
          items={items}
          maxItems={maxItems}
          separator={separator}
        />
      ) : (
        children
      )}
    </nav>
  );
};

/** Ordered list for a hand-composed trail. */
export const BreadcrumbList = ({
  className,
  ...props
}: React.ComponentProps<"ol">) => (
  <ol
    className={cn(
      "text-muted-foreground flex flex-wrap items-center text-sm wrap-anywhere",
      className,
    )}
    data-slot="breadcrumb-list"
    {...props}
  />
);

/** A single level in a composed trail. */
export const BreadcrumbItem = ({
  className,
  ...props
}: React.ComponentProps<"li">) => (
  <li
    className={cn("inline-flex min-w-0 items-center gap-1.5", className)}
    data-slot="breadcrumb-item"
    {...props}
  />
);

const actionClassName =
  "text-muted-foreground hover:text-foreground ease-fluid focus-visible:outline-ring relative inline-flex min-w-0 items-center gap-1.5 rounded-sm underline-offset-4 transition-colors duration-150 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3";

/** Parent link. Use render to supply a router link. */
export const BreadcrumbLink = ({
  className,
  render,
  ...props
}: useRender.ComponentProps<"a">) =>
  useRender({
    defaultTagName: "a",
    props: mergeProps<"a">(
      { className: cn(actionClassName, className) },
      props,
    ),
    render,
    state: { slot: "breadcrumb-link" },
  });

/** Non-interactive label for the current page. */
export const BreadcrumbPage = ({
  className,
  ...props
}: React.ComponentProps<"span">) => (
  <span
    aria-current="page"
    className={cn(
      "text-foreground inline-flex min-w-0 items-center gap-1.5 font-medium",
      className,
    )}
    data-slot="breadcrumb-page"
    {...props}
  />
);

/** Decorative divider. The default chevron mirrors in right-to-left layouts. */
export const BreadcrumbSeparator = ({
  children,
  className,
  ...props
}: React.ComponentProps<"li">) => (
  <li
    aria-hidden="true"
    className={cn(
      "text-muted-foreground/60 flex w-5 shrink-0 justify-center select-none [&>svg]:size-3.5",
      className,
    )}
    data-slot="breadcrumb-separator"
    role="presentation"
    {...props}
  >
    {children ?? <CaretRightIcon aria-hidden className="rtl:rotate-180" />}
  </li>
);

/** Ellipsis with a translated text alternative for a custom overflow trigger. */
export const BreadcrumbEllipsis = ({
  className,
  ...props
}: React.ComponentProps<"span">) => {
  const t = useTranslations("core.global");

  return (
    <span
      className={cn(
        "flex h-5.5 w-6.5 items-center justify-center rounded-sm [&>svg]:size-4",
        className,
      )}
      data-slot="breadcrumb-ellipsis"
      {...props}
    >
      <DotsThreeIcon aria-hidden />
      <span className="sr-only">{t("more_navigation")}</span>
    </span>
  );
};

const Label = ({
  item,
  menu = false,
}: {
  item: BreadcrumbEntry;
  menu?: boolean;
}) => (
  <>
    {item.icon && (
      <span aria-hidden className="shrink-0 [&>svg]:size-3.5">
        {item.icon}
      </span>
    )}
    <span
      className={menu ? "wrap-anywhere" : "max-w-50 truncate"}
      dir="auto"
      title={menu ? undefined : item.label}
    >
      {item.label}
    </span>
  </>
);

const Parent = ({ item }: { item: BreadcrumbEntry }) => {
  if (item.href !== undefined) {
    return (
      <BreadcrumbLink href={item.href} onClick={item.onClick}>
        <Label item={item} />
      </BreadcrumbLink>
    );
  }
  if (item.onClick) {
    return (
      <button className={actionClassName} onClick={item.onClick} type="button">
        <Label item={item} />
      </button>
    );
  }
  return <Label item={item} />;
};

const Overflow = ({ items }: Pick<TrailProps, "items">) => {
  const t = useTranslations("core.global");
  const label = t("breadcrumb_more", { count: items.length });

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          aria-label={label}
          className={cn(
            actionClassName,
            "hover:bg-accent hover:text-accent-foreground data-popup-open:bg-accent data-popup-open:text-accent-foreground pointer-coarse:after:-inset-x-2.25",
          )}
          render={<DropdownMenuTrigger />}
        >
          <BreadcrumbEllipsis aria-hidden />
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent className="w-max max-w-[min(20rem,var(--available-width))]">
        {items.map((item, index) => (
          // react-doctor-disable-next-line react-doctor/no-array-index-as-key
          <DropdownMenuItem
            disabled={item.href === undefined && !item.onClick}
            // A level can repeat the name and destination of its parent.
            // oxlint-disable-next-line react/no-array-index-key
            key={`${index}:${item.label}`}
            nativeButton={item.href === undefined}
            render={
              item.href !== undefined ? (
                // `DropdownMenuItem` puts its children inside the link.
                // react-doctor-disable-next-line react-doctor/anchor-has-content
                <a href={item.href} onClick={item.onClick} />
              ) : (
                <button onClick={item.onClick} type="button" />
              )
            }
          >
            <Label item={item} menu />
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const BreadcrumbTrail = ({
  items,
  maxItems = 4,
  separator = "chevron",
}: TrailProps) => {
  const [capacity, setCapacity] = React.useState(Infinity);
  const observe = React.useCallback((list: HTMLOListElement | null) => {
    if (!list || typeof ResizeObserver === "undefined") return;
    // Allow roughly 4rem of readable text per parent, a divider and extra room
    // for the current page. The menu takes less space than a full parent.
    const measure = () => {
      const rem = Number.parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      );
      const width = list.clientWidth / rem;
      setCapacity(Math.max(2, Math.floor((width - 1.5) / 5.25)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  const limit = Math.min(capacity, Math.max(3, Math.floor(maxItems)));
  const hidden =
    items.length > limit
      ? items.slice(1, items.length - Math.max(1, limit - 2))
      : [];
  const visible = [items[0], ...items.slice(1 + hidden.length)];
  const current = React.useRef<HTMLSpanElement>(null);
  const page = items[items.length - 1].label;
  const previous = React.useRef(page);
  React.useLayoutEffect(() => {
    if (previous.current === page) return;
    previous.current = page;
    const node = current.current;
    if (
      !node ||
      document.activeElement?.matches(":focus-visible") ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const offset = getComputedStyle(node).direction === "rtl" ? -6 : 6;
    const animation = node.animate(
      [
        { opacity: 0, transform: `translateX(${offset}px)` },
        { opacity: 1, transform: "translateX(0)" },
      ],
      { duration: 260, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
    return () => animation.cancel();
  }, [page]);

  const divider = (
    <BreadcrumbSeparator>
      {separator === "chevron"
        ? undefined
        : separator === "slash"
          ? "/"
          : separator}
    </BreadcrumbSeparator>
  );
  return (
    <BreadcrumbList className="min-h-5.5 flex-nowrap" ref={observe}>
      {visible.map((item, index) => {
        const last = index === visible.length - 1;
        return (
          // Each position is a fixed level. The menu stays mounted as the trail changes.
          // react-doctor-disable-next-line react-doctor/no-array-index-as-key
          <React.Fragment
            // oxlint-disable-next-line react/no-array-index-key
            key={index}
          >
            {index === 1 && hidden.length > 0 && (
              <>
                {divider}
                <BreadcrumbItem className="shrink-0">
                  <Overflow items={hidden} />
                </BreadcrumbItem>
              </>
            )}
            {index > 0 && divider}
            <BreadcrumbItem className={cn(!last && "shrink-2")}>
              {last ? (
                <BreadcrumbPage ref={current}>
                  <Label item={item} />
                </BreadcrumbPage>
              ) : (
                <Parent item={item} />
              )}
            </BreadcrumbItem>
          </React.Fragment>
        );
      })}
    </BreadcrumbList>
  );
};
