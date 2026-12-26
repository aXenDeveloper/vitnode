import type React from "react";

import { sharedItemPart } from "@vitnode/core/tanstack/view-transitions";
import { cn } from "cn";
import { Card as FumadocsCard } from "fumadocs-ui/components/card";

export const Card = ({
  className,
  href,
  icon,
  title,
  ...props
}: React.ComponentProps<typeof FumadocsCard>) => (
  <FumadocsCard
    className={cn(
      "bg-card text-card-foreground border-border ease-fluid rounded-xl shadow-xs transition-[box-shadow,border-color] duration-150",
      href && "hover:border-input hover:shadow-sm",
      className,
    )}
    href={href}
    icon={icon ? <span className="text-fd-primary flex">{icon}</span> : null}
    title={
      href?.startsWith("/") ? (
        <span {...sharedItemPart(href.replace(/#.*$/, ""), "title")}>
          {title}
        </span>
      ) : (
        title
      )
    }
    {...props}
  />
);
