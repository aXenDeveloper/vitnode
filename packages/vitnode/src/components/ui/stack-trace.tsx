import { cn } from "cn";
import { useId } from "react";

import { CopyButton } from "./copy-button";
import { Label } from "./label";
import { parseStackTrace } from "./parse-stack-trace";
import { Tabs, TabsContent, TabsList, TabsPanels, TabsTrigger } from "./tabs";
import { Textarea } from "./textarea";

interface StackTraceProps {
  /** Classes for the outer container. */
  className?: string;
  /** Localized name for the ordered list and its tab. */
  framesLabel: string;
  /** Localized label for the complete, unmodified log. */
  rawLabel: string;
  /** Original log text. Only pass data the current viewer may read. */
  value: string;
}

/**
 * Displays JavaScript stack frames alongside the complete log. Falls back to
 * plain text for unrecognized logs and logs longer than 500 lines.
 * @example <StackTrace framesLabel="Stack trace" rawLabel="Full log" value={log} />
 */
export const StackTrace = ({
  className,
  framesLabel,
  rawLabel,
  value,
}: StackTraceProps) => {
  const id = useId();
  const trace = parseStackTrace(value);
  const raw = (
    <Textarea
      aria-label={rawLabel}
      className="min-h-30 overscroll-contain font-mono"
      dir="ltr"
      id={id}
      readOnly
      value={value}
    />
  );
  const copy = <CopyButton content={value} size="icon-sm" variant="ghost" />;

  return (
    <div className={cn("min-w-0", className)} data-slot="stack-trace">
      {trace ? (
        <Tabs defaultValue="frames">
          <div className="flex items-center justify-between gap-2">
            <TabsList aria-label={framesLabel}>
              <TabsTrigger value="frames">{framesLabel}</TabsTrigger>
              <TabsTrigger value="raw">{rawLabel}</TabsTrigger>
            </TabsList>
            {copy}
          </div>
          <TabsPanels>
            <TabsContent
              className="max-h-96 overflow-y-auto overscroll-contain rounded-lg border font-mono leading-relaxed wrap-anywhere"
              dir="ltr"
              value="frames"
            >
              {trace.message && (
                <p className="bg-muted text-foreground border-b px-3 py-2 font-medium whitespace-pre-wrap">
                  {trace.message}
                </p>
              )}
              <ol
                aria-label={framesLabel}
                className="text-muted-foreground list-decimal divide-y ps-10 tabular-nums"
              >
                {trace.frames.map(frame => (
                  <li className="p-2" key={frame.sourceLine}>
                    {frame.name && (
                      <span className="text-foreground block font-medium">
                        {frame.name}
                      </span>
                    )}
                    <code>{frame.location}</code>
                  </li>
                ))}
              </ol>
            </TabsContent>
            <TabsContent value="raw">{raw}</TabsContent>
          </TabsPanels>
        </Tabs>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <Label
              className="text-muted-foreground text-xs font-medium"
              htmlFor={id}
            >
              {rawLabel}
            </Label>
            {copy}
          </div>
          {raw}
        </div>
      )}
    </div>
  );
};
