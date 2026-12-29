import type { CSSProperties } from "react";

import { FolderOpenIcon } from "@phosphor-icons/react/ssr";
import {
  Card,
  CardHeader,
  CardIcon,
  CardTitle,
  CardContent,
} from "@vitnode/core/components/ui/card";
import { glideSidebarIndicators } from "@vitnode/core/components/ui/sidebar-glide";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { BlogIndexCategory } from "./blog-queries";

import { BlogCategorySwatch, categoryBorder, categoryStyle } from "./blog-card";

interface BlogCategoryNavProps {
  categories: BlogIndexCategory[];
  categoryHref: (category: BlogIndexCategory | undefined) => string;
  selected: number | undefined;
  total: number;
}

const visibleCategories = ({ categories, selected }: BlogCategoryNavProps) =>
  categories.filter(
    category => category.articleCount > 0 || category.id === selected,
  );

const SLIDE_WINDOW_MS = 1000;

let lastActive: null | {
  at: number;
  height: string;
  translate: string;
  width: string;
} = null;

export const BlogCategorySidebar = (props: BlogCategoryNavProps) => {
  const t = useTranslations("@vitnode/blog.list");
  const { categories, categoryHref, selected, total } = props;
  const glideRef = React.useRef<HTMLDivElement>(null);
  const activeRef = React.useRef<HTMLSpanElement>(null);
  const active = categories.find(category => category.id === selected);

  React.useEffect(() => {
    const area = glideRef.current;
    const indicator = activeRef.current;
    if (!area || !indicator) return;

    if (lastActive && Date.now() - lastActive.at < SLIDE_WINDOW_MS) {
      indicator.style.transitionProperty = "none";
      indicator.style.translate = lastActive.translate;
      indicator.style.width = lastActive.width;
      indicator.style.height = lastActive.height;
      indicator.style.opacity = "1";
      indicator.getBoundingClientRect();
      indicator.style.transitionProperty = "";
    }

    return glideSidebarIndicators(area);
  }, []);

  const rememberActive = () => {
    const indicator = activeRef.current;
    if (!indicator) return;

    lastActive = {
      at: Date.now(),
      height: indicator.style.height,
      translate: indicator.style.translate,
      width: indicator.style.width,
    };
  };

  return (
    <Card
      size="sm"
      render={
        <nav aria-labelledby="blog-categories" data-page-transition="fade" />
      }
    >
      <CardHeader>
        <CardIcon>
          <FolderOpenIcon aria-hidden="true" weight="duotone" />
        </CardIcon>
        <CardTitle render={<h2 id="blog-categories" />}>
          {t("categories")}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-1">
        <div
          className="group/blog-nav relative"
          ref={glideRef}
          style={
            {
              ...categoryStyle(active),
              "--blog-active": active
                ? "color-mix(in oklch, var(--blog-category) 14%, transparent)"
                : "var(--muted)",
            } as CSSProperties
          }
        >
          <span
            aria-hidden="true"
            className="bg-accent ease-fluid pointer-events-none absolute top-0 left-0 rounded-md opacity-0 transition-[translate,width,height,opacity,scale] duration-200 data-hidden:duration-150 motion-safe:data-pressed:scale-98 motion-reduce:transition-opacity"
            data-sidebar="hover-indicator"
          />
          <span
            aria-hidden="true"
            className="ease-fluid pointer-events-none absolute top-0 left-0 rounded-md bg-(--blog-active) opacity-0 transition-[translate,width,height,scale,background-color] duration-300 motion-safe:data-pressed:scale-98 motion-reduce:transition-none"
            data-sidebar="active-indicator"
            ref={activeRef}
          />
          <ul className="flex flex-col gap-0.5">
            {[undefined, ...visibleCategories(props)].map(category => {
              const isActive = selected === category?.id;
              const count = category ? category.articleCount : total;

              return (
                <li key={category?.id ?? "all"}>
                  <HrefLink
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "group/item focus-visible:ring-ring/50 relative flex min-h-9 items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm leading-snug transition-[background-color,color,scale] motion-safe:active:scale-98 focus-visible:ring-3 focus-visible:outline-none pointer-coarse:min-h-11",
                      isActive
                        ? "text-foreground bg-(--blog-active)"
                        : "text-muted-foreground hover:bg-accent hover:text-foreground",
                      "group-data-glide/blog-nav:bg-transparent group-data-glide/blog-nav:hover:bg-transparent group-data-glide/blog-nav:active:scale-100",
                    )}
                    data-active={isActive ? "" : undefined}
                    data-sidebar="menu-button"
                    href={categoryHref(category)}
                    onClick={rememberActive}
                    preload="viewport"
                  >
                    <BlogCategorySwatch category={category} />
                    <span className="min-w-0 flex-1 wrap-anywhere">
                      {category?.name ?? t("all_articles")}
                    </span>
                    <span
                      className={cn(
                        "inline-flex h-5 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-medium tabular-nums transition-colors",
                        isActive
                          ? "bg-card text-foreground"
                          : "bg-muted text-muted-foreground group-hover/item:bg-card",
                      )}
                    >
                      <span aria-hidden="true">{count}</span>
                      <span className="sr-only">
                        {t("article_count", { count })}
                      </span>
                    </span>
                  </HrefLink>
                </li>
              );
            })}
          </ul>
        </div>
      </CardContent>
    </Card>
  );
};

export const BlogCategoryChips = (props: BlogCategoryNavProps) => {
  const t = useTranslations("@vitnode/blog.list");
  const { categoryHref, selected } = props;
  const navRef = React.useRef<HTMLElement>(null);

  // Reveal the current category without scrolling the page on back navigation.
  React.useLayoutEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector('[aria-current="page"]');
    if (!nav || !active) return;

    const reveal = () => {
      const strip = nav.getBoundingClientRect();
      const chip = active.getBoundingClientRect();
      if (chip.left < strip.left || chip.right > strip.right) {
        nav.scrollBy({
          left: chip.left - strip.left + (chip.width - strip.width) / 2,
        });
      }
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [selected, props.categories]);

  return (
    <nav
      aria-label={t("categories")}
      ref={navRef}
      className="no-scrollbar scroll-fade-x overflow-x-auto overscroll-x-contain py-1"
      data-page-transition="fade"
    >
      <ul className="flex w-max gap-2">
        {[undefined, ...visibleCategories(props)].map(category => {
          const isActive = selected === category?.id;

          return (
            <li key={category?.id ?? "all"}>
              <HrefLink
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "focus-visible:inset-ring-ring relative inline-flex h-9 max-w-64 shrink-0 items-center gap-2 rounded-md border px-3 text-sm font-medium transition-[background-color,color,border-color] duration-150 ease-out before:absolute before:inset-x-0 before:-inset-y-1 focus-visible:inset-ring-2 focus-visible:outline-none pointer-coarse:h-11",
                  isActive
                    ? "bg-card text-foreground"
                    : "bg-card text-muted-foreground border-border hover:text-foreground",
                )}
                href={categoryHref(category)}
                preload="viewport"
                style={{
                  ...categoryStyle(category),
                  ...(isActive
                    ? {
                        borderColor: category
                          ? categoryBorder
                          : "color-mix(in oklch, var(--foreground) 35%, transparent)",
                      }
                    : {}),
                }}
              >
                <BlogCategorySwatch category={category} />
                <span className="truncate">
                  {category?.name ?? t("all_articles")}
                </span>
              </HrefLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};
