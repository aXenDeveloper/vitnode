import { CaretDownIcon, TranslateIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "./collapsible";

interface Language {
  label: string;
  locale: string;
}

export interface TranslatePanelProps {
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  defaultExpanded?: boolean;
  hideSourceLabel: string;
  showSourceLabel: string;
  source: Language & { content: React.ReactNode; preview: string };
  status?: React.ReactNode;
  target: Language;
}

/** Compare a read-only source with a live editor. The host owns translation and saving. */
export const TranslatePanel = ({
  action,
  children,
  className,
  defaultExpanded = true,
  hideSourceLabel,
  showSourceLabel,
  source,
  status,
  target,
}: TranslatePanelProps) => {
  const [expanded, setExpanded] = React.useState(defaultExpanded);

  return (
    <div
      className={cn("@container/translate", className)}
      data-slot="translate-panel"
    >
      <div
        className={cn(
          "grid min-w-0 grid-cols-1 items-start gap-4",
          expanded && "@3xl/translate:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]",
        )}
      >
        <Collapsible
          className="bg-muted/40 min-w-0 rounded-lg border"
          onOpenChange={setExpanded}
          open={expanded}
        >
          <CollapsibleTrigger
            aria-label={expanded ? hideSourceLabel : showSourceLabel}
            className="hover:bg-muted focus-visible:ring-ring flex min-h-10 w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm focus-visible:ring-2"
            type="button"
          >
            <CaretDownIcon
              aria-hidden
              className={cn(
                "text-muted-foreground size-4 shrink-0 transition-[rotate] duration-200 ease-out motion-reduce:transition-none",
                expanded && "rotate-180",
              )}
            />
            <span className="truncate font-medium">{source.label}</span>
            {!expanded && (
              <span
                className="text-muted-foreground flex-1 truncate"
                dir="auto"
                lang={source.locale}
              >
                {source.preview}
              </span>
            )}
          </CollapsibleTrigger>
          <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height,opacity] duration-200 ease-out data-ending-style:h-0 data-ending-style:opacity-0 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-opacity">
            <section
              aria-label={source.label}
              className="focus-visible:ring-ring max-h-96 overflow-auto border-t p-3 text-sm leading-relaxed wrap-anywhere focus-visible:ring-2 focus-visible:ring-inset @3xl/translate:max-h-[65dvh]"
              dir="auto"
              lang={source.locale}
              tabIndex={0}
            >
              {source.content}
            </section>
          </CollapsibleContent>
        </Collapsible>
        <section
          aria-label={target.label}
          className="flex min-w-0 flex-col gap-2"
        >
          <div className="flex min-h-10 flex-wrap items-center gap-2 text-sm">
            <TranslateIcon
              aria-hidden
              className="text-primary size-5 shrink-0"
              weight="duotone"
            />
            <span className="truncate font-medium">{target.label}</span>
            {status && (
              <span className="text-muted-foreground text-xs" role="status">
                {status}
              </span>
            )}
            {action && <div className="ms-auto">{action}</div>}
          </div>
          <div className="min-w-0" lang={target.locale}>
            {children}
          </div>
        </section>
      </div>
    </div>
  );
};
