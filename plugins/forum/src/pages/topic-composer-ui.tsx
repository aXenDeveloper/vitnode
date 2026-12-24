import { CheckIcon } from "@phosphor-icons/react/ssr";
import {
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { cn } from "cn";
import React from "react";

/**
 * A titled topic composer card with the same header and padded panel as
 * the AdminCP article editor.
 */
export const ComposerFrame = ({
  action,
  children,
  description,
  icon: Icon,
  panelClassName,
  title,
}: {
  action?: React.ReactNode;
  children: React.ReactNode;
  description?: React.ReactNode;
  icon: React.ElementType<{
    "aria-hidden"?: boolean;
    className?: string;
    weight?: "duotone";
  }>;
  panelClassName?: string;
  title: React.ReactNode;
}) => {
  const titleId = React.useId();

  return (
    <Card
      aria-labelledby={titleId}
      className="w-full"
      render={<section />}
      variant="secondary"
    >
      <CardHeader>
        <CardTitle
          className="flex items-center gap-2"
          id={titleId}
          render={<h2 />}
        >
          <Icon
            aria-hidden
            className="text-muted-foreground size-4 shrink-0"
            weight="duotone"
          />
          {title}
        </CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      <CardPanel>
        <div className={cn("flex flex-col gap-4 p-4", panelClassName)}>
          {children}
        </div>
      </CardPanel>
    </Card>
  );
};

/** A thin bar filled to `done / total`, green once everything is done. */
export const ProgressMeter = ({
  done,
  total,
}: {
  done: number;
  total: number;
}) => (
  <div aria-hidden className="bg-muted h-1.5 overflow-hidden rounded-full">
    <div
      className={cn(
        "h-full origin-left rounded-full transition-[scale,background-color] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
        done === total ? "bg-success" : "bg-primary",
      )}
      style={{ scale: `${total === 0 ? 1 : done / total} 1` }}
    />
  </div>
);

/** A round check that pops in (scale + fade) when `ok` turns on. */
export const CheckMark = ({ ok }: { ok: boolean }) => (
  <span
    aria-hidden
    className={cn(
      "grid size-5 shrink-0 place-items-center rounded-full transition-[background-color,box-shadow] duration-200 ease-out",
      ok
        ? "bg-primary text-primary-foreground"
        : "ring-foreground/20 ring-1 ring-inset",
    )}
  >
    <CheckIcon
      aria-hidden
      className={cn(
        "size-3 transition-[scale,opacity,filter] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-opacity",
        ok
          ? "scale-100 opacity-100 blur-none"
          : "scale-25 opacity-0 blur-[2px]",
      )}
      strokeWidth={3}
    />
  </span>
);
