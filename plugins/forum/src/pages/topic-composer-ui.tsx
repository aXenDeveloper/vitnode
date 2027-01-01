import { CheckIcon } from "@phosphor-icons/react/ssr";
import { AutoHeight } from "@vitnode/core/components/ui/auto-height";
import {
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
} from "@vitnode/core/components/ui/collapsible";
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

/** The `gap-*` of the column a fold sits in. */
const FOLD_GAPS = {
  "2.5": { content: "pb-2.5", root: "-mb-2.5" },
  "3": { content: "pb-3", root: "-mb-3" },
  "6": { content: "pb-6", root: "-mb-6" },
} as const;

/**
 * A part of the composer only some forums show, in a column with `gap`. Its
 * space opens and closes instead of popping in, and follows its height when
 * another forum shows it differently. Without `children` the last ones stay
 * until it has closed.
 */
export const ForumFold = ({
  children,
  gap,
  render,
}: {
  children: React.ReactNode;
  gap: keyof typeof FOLD_GAPS;
  render?: React.ReactElement;
}) => {
  const [shown, setShown] = React.useState(children);
  if (children && children !== shown) setShown(children);

  return (
    // Takes back the column's gap, which the content carries while it is open.
    <Collapsible
      aria-hidden={!children}
      className={FOLD_GAPS[gap].root}
      open={!!children}
      render={render}
    >
      <CollapsibleContent className="-mx-1 grid grid-cols-1 grid-rows-[1fr] transition-[grid-template-rows,opacity] duration-250 ease-in-out data-ending-style:grid-rows-[0fr] data-ending-style:opacity-0 data-ending-style:duration-200 data-starting-style:grid-rows-[0fr] data-starting-style:opacity-0 motion-reduce:transition-opacity motion-reduce:duration-150">
        <div className="min-h-0 min-w-0 overflow-hidden">
          <AutoHeight>
            {/* Room for focus rings, which the fold would cut off. */}
            <div className={cn("px-1", FOLD_GAPS[gap].content)}>{shown}</div>
          </AutoHeight>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
};

/**
 * The forum a folding field shows: the chosen one, or the last one that had the
 * field while it closes.
 */
export const useFoldForum = (forumId: number, hasField: boolean): number => {
  const [last, setLast] = React.useState(forumId);
  if (hasField && last !== forumId) setLast(forumId);

  return hasField ? forumId : last;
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
      weight="bold"
    />
  </span>
);
