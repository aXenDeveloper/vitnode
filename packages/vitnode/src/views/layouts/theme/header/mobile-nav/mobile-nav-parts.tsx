import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";

import { DynamicIcon } from "@/components/ui/dynamic-icon";
import { isExternalNavigationHref } from "@/lib/navigation";

import type { HeaderNavChildItem, HeaderNavIcon } from "../header-nav";

import { NavPreviewContext } from "../nav-preview-context";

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
