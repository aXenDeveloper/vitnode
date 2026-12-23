import { CaretRightIcon } from "@phosphor-icons/react/ssr";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

/** Past entries folded under a quiet text trigger. `children` are `li`s. */
export const HistoryCollapsible = ({
  children,
  className,
  label,
}: {
  children: React.ReactNode;
  className?: string;
  label: string;
}) => (
  <Collapsible className={className}>
    <CollapsibleTrigger
      className="group/history text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 relative flex items-center gap-1 rounded-md text-sm outline-none after:absolute after:-inset-x-2 after:-inset-y-2.5 focus-visible:ring-3"
      type="button"
    >
      <CaretRightIcon
        aria-hidden="true"
        className="size-3.5 transition-transform duration-200 group-data-panel-open/history:rotate-90 motion-reduce:transition-none"
      />
      {label}
    </CollapsibleTrigger>
    <CollapsibleContent className="ease-fluid h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-250 data-ending-style:h-0 data-ending-style:opacity-0 data-ending-style:duration-180 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-none">
      <ul className="flex flex-col gap-3 pt-3">{children}</ul>
    </CollapsibleContent>
  </Collapsible>
);
