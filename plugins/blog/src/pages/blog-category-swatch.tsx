import type { ComponentProps, CSSProperties } from "react";

import { cn } from "cn";

import type { BlogCategory } from "./blog-queries";

export const categoryStyle = (
  category: Pick<BlogCategory, "color"> | undefined,
): CSSProperties =>
  ({
    "--blog-category": category
      ? (category.color ?? "var(--muted-foreground)")
      : "var(--foreground)",
  }) as CSSProperties;

export const categoryBorder =
  "color-mix(in oklch, var(--blog-category) 85%, var(--foreground) 15%)";

export const BlogCategorySwatch = ({
  category,
  className,
  ...props
}: Omit<ComponentProps<"span">, "children" | "style"> & {
  category?: Pick<BlogCategory, "color">;
}) => (
  <span
    aria-hidden="true"
    className={cn(
      "ring-foreground/15 size-3 shrink-0 rounded-xs bg-(--blog-category) ring-1 ring-inset",
      className,
    )}
    style={categoryStyle(category)}
    {...props}
  />
);
