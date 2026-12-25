import type { ReactNode } from "react";

import { cn } from "cn";

/**
 * Opens the room a block needs when `open` turns on and closes it when it
 * turns off, so the page below glides instead of jumping; the content fades
 * in as it opens and out, quicker, as it closes. Keep it mounted, so the first
 * opening animates too; no motion on page load. Inert while closed. Put it in
 * a parent without `gap`: the spacing above comes from `className`, inside
 * the folding part. Don't nest one in another.
 */
export const FoldReveal = ({
  children,
  className,
  open,
  outerClassName,
}: {
  children: ReactNode;
  /** The content's wrapper, e.g. its spacing above. */
  className?: string;
  open: boolean;
  /** The folding element itself. */
  outerClassName?: string;
}) => (
  <div
    className={cn(
      "group/fold grid grid-rows-[0fr] transition-[grid-template-rows] duration-200 ease-in-out data-open:grid-rows-[1fr] data-open:duration-250 motion-reduce:transition-none",
      outerClassName,
    )}
    aria-hidden={!open}
    data-open={open ? "" : undefined}
    inert={!open}
  >
    <div className="min-h-0 overflow-hidden">
      <div
        className={cn(
          "ease-fluid -translate-y-2 opacity-0 transition-[opacity,translate] duration-150 group-data-open/fold:translate-y-0 group-data-open/fold:opacity-100 group-data-open/fold:duration-250 motion-reduce:translate-y-0 motion-reduce:transition-opacity motion-reduce:duration-150 motion-reduce:group-data-open/fold:duration-150",
          className,
        )}
      >
        {children}
      </div>
    </div>
  </div>
);
