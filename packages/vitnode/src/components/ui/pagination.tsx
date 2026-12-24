import type { VariantProps } from "class-variance-authority";

import {
  CaretLeftIcon,
  CaretRightIcon,
  DotsThreeIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { buttonVariants } from "@/components/ui/button";

import { MovingHighlight } from "./moving-highlight";

/** A `<nav>` for page links, with a translated `aria-label`. */
function Pagination({ className, ...props }: React.ComponentProps<"nav">) {
  const t = useTranslations("core.global");

  return (
    <nav
      aria-label={t("pagination")}
      className={cn("mx-auto flex w-full justify-center", className)}
      data-slot="pagination"
      role="navigation"
      {...props}
    />
  );
}

/** The list of {@link PaginationItem}s. */
function PaginationContent({
  children,
  className,
  ...props
}: React.ComponentProps<"ul">) {
  return (
    <ul
      className={cn("relative isolate flex items-center gap-1", className)}
      data-slot="pagination-content"
      {...props}
    >
      <MovingHighlight
        as="li"
        className="bg-foreground/5 rounded-md"
        hover='[data-slot="pagination-link"]:not([aria-disabled=true]):not([data-step])'
        slot="pagination-hover"
      />
      <MovingHighlight
        as="li"
        className="bg-secondary rounded-md"
        selected='[aria-current="page"]'
        slot="pagination-selection"
      />
      {children}
    </ul>
  );
}

/** One entry in the pagination list. */
function PaginationItem({ ...props }: React.ComponentProps<"li">) {
  return <li data-slot="pagination-item" {...props} />;
}

type PaginationLinkProps = Pick<VariantProps<typeof buttonVariants>, "size"> &
  React.ComponentProps<"a"> & {
    isActive?: boolean;
  };

/**
 * A page link. `isActive` marks the current page (`aria-current="page"`,
 * muted fill); `size` defaults to `icon-sm`.
 */
function PaginationLink({
  className,
  isActive,
  size = "icon-sm",
  ...props
}: PaginationLinkProps) {
  return (
    <a
      aria-current={isActive ? "page" : undefined}
      className={cn(
        buttonVariants({ size, variant: "ghost" }),
        "hover:bg-transparent",
        isActive &&
          "text-secondary-foreground [ul:not(:has(>[data-slot=pagination-selection][data-visible]))_&]:bg-secondary cursor-default",
        size === "icon-sm" && "w-auto min-w-8 px-2 tabular-nums",
        size === "icon" && "w-auto min-w-10 px-2 tabular-nums",
        className,
      )}
      data-active={isActive}
      data-slot="pagination-link"
      {...props}
    />
  );
}

const stepClassName =
  "border-border bg-card text-muted-foreground hover:border-input hover:bg-muted hover:text-card-foreground aria-disabled:shadow-none";

/**
 * A link to the previous page. The label hides on small screens; `text`
 * replaces the translated "Previous".
 */
function PaginationPrevious({
  className,
  text,
  ...props
}: React.ComponentProps<typeof PaginationLink> & { text?: string }) {
  const t = useTranslations("core.global");

  return (
    <PaginationLink
      aria-label={t("previous_page")}
      className={cn(stepClassName, "px-2 sm:pe-3", className)}
      data-step=""
      size="sm"
      {...props}
    >
      <CaretLeftIcon
        aria-hidden
        className="rtl:rotate-180"
        data-icon="inline-start"
      />
      <span className="hidden sm:block">{text ?? t("previous")}</span>
    </PaginationLink>
  );
}

/**
 * A link to the next page. The label hides on small screens; `text` replaces
 * the translated "Next".
 */
function PaginationNext({
  className,
  text,
  ...props
}: React.ComponentProps<typeof PaginationLink> & { text?: string }) {
  const t = useTranslations("core.global");

  return (
    <PaginationLink
      aria-label={t("next_page")}
      className={cn(stepClassName, "px-2 sm:ps-3", className)}
      data-step=""
      size="sm"
      {...props}
    >
      <span className="hidden sm:block">{text ?? t("next")}</span>
      <CaretRightIcon
        aria-hidden
        className="rtl:rotate-180"
        data-icon="inline-end"
      />
    </PaginationLink>
  );
}

/** A `…` gap between page links, with a translated screen-reader label. */
function PaginationEllipsis({
  className,
  ...props
}: React.ComponentProps<"span">) {
  const t = useTranslations("core.global");

  return (
    <span
      className={cn(
        "text-muted-foreground flex size-8 items-center justify-center [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      data-slot="pagination-ellipsis"
      {...props}
    >
      <DotsThreeIcon aria-hidden="true" />
      <span className="sr-only">{t("more_pages")}</span>
    </span>
  );
}

export {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
};
